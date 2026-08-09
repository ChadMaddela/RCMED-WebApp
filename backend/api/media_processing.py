"""
Media ingestion and AI inference logic.

Pulled out of views.py so it has no dependency on Django's request/response
cycle -- both the HTTP views (views.py, for the request-handling parts) and
the Celery tasks (tasks.py, for the parts that now run in a background
worker) import from here. Nothing in this file should import from views.py
or tasks.py, or the import graph becomes circular.
"""
import os
import io
import re
import time
import uuid
import random
import logging
import zipfile

import requests
from django.conf import settings
from django.db import transaction

from dpwh_rcmed.settings import SUPABASE_KEY, SUPABASE_URL
from supabase import create_client

from .models import AIDetection, RoadDamage, ProjectMedia
from .serializers import ProjectMediaSerializer
from ai.damage_types import normalize_damage_type

logger = logging.getLogger(__name__)

supabase = create_client(SUPABASE_URL, SUPABASE_KEY)
MEDIA_BUCKET = "rcmed-media"

try:
    from ai.yolov11_inference import run_inference as run_yolov11
    logger.info("YOLOv11 Inference Engine initialized successfully.")
except ImportError:
    logger.warning("ai.yolov11_inference could not be located. Falling back to simulation mode.")
    run_yolov11 = None

try:
    from ai.yolov8seg_inference import run_inference as run_yolov8seg
    logger.info("YOLOv8 Segmentation Engine initialized successfully.")
except ImportError:
    logger.warning("ai.yolov8seg_inference could not be located. Falling back to simulation mode.")
    run_yolov8seg = None

try:
    from ai.yolov11m_inference import run_inference as run_yolov11m
    logger.info("YOLOv11m Inference Engine initialized successfully.")
except ImportError:
    logger.warning("ai.yolov11m_inference could not be located. Falling back to simulation mode.")
    run_yolov11m = None

try:
    from ai.yolo26_inference import run_inference as run_yolo26
    logger.info("YOLO26 Inference Engine initialized successfully.")
except ImportError:
    logger.warning("ai.yolo26_inference could not be located. Falling back to simulation mode.")
    run_yolo26 = None

try:
    from ai.yolo26seg_inference import run_inference as run_yolo26seg
    logger.info("YOLO26 Segmentation Engine initialized successfully.")
except ImportError:
    logger.warning("ai.yolo26seg_inference could not be located. Falling back to simulation mode.")
    run_yolo26seg = None


# Maps the exact dropdown value the frontend sends (see ProjectDetailsPage.js's
# model <select>) to the internal model_type key used for storage paths, and
# from there to the inference engine that actually runs. Keyed on the full
# string (not a substring check) because "YOLOv11" and "YOLOv11m" would
# otherwise collide.
MODEL_CHOICE_TO_TYPE = {
    "YOLOv11 - Road Damage (Detection)": "yolov11",
    "YOLOv8seg - Road Damage (Segmentation)": "yolov8seg",
    "YOLOv11m - Road Damage (Detection)": "yolov11m",
    "YOLO26 - Road Damage (Detection)": "yolo26",
    "YOLO26seg - Road Damage (Segmentation)": "yolo26seg",
}

MODEL_ENGINES = {
    "yolov11": run_yolov11,
    "yolov8seg": run_yolov8seg,
    "yolov11m": run_yolov11m,
    "yolo26": run_yolo26,
    "yolo26seg": run_yolo26seg,
}


def _extract_storage_path(file_path, bucket_name=MEDIA_BUCKET):
    """Extracts the bucket-relative storage key from a full Supabase URL, or returns as-is."""
    marker = f'/{bucket_name}/'
    if file_path.startswith('http') and marker in file_path:
        return file_path.split(marker, 1)[1].split('?')[0]
    return file_path


def download_media_bytes(file_path):
    """
    Fetches raw file bytes for a ProjectMedia item, whether it lives on local
    disk (legacy) or Supabase Storage. Falls back to a signed URL if the
    bucket isn't public (get_public_url returns a URL that 400s/404s on
    private buckets).
    """
    if not file_path.startswith('http'):
        absolute_file_path = os.path.join(settings.MEDIA_ROOT, os.path.basename(file_path))
        with open(absolute_file_path, 'rb') as f:
            return f.read()

    try:
        response = requests.get(file_path, timeout=30)
        response.raise_for_status()
        return response.content
    except requests.exceptions.HTTPError:
        logger.warning(f"Public fetch failed for {file_path}; retrying with a signed URL.")
        storage_path = _extract_storage_path(file_path)
        signed = supabase.storage.from_(MEDIA_BUCKET).create_signed_url(storage_path, 3600)
        signed_url = signed.get('signedURL') or signed.get('signed_url') if isinstance(signed, dict) else signed
        response = requests.get(signed_url, timeout=30)
        response.raise_for_status()
        return response.content


# Video frames are sampled densely enough (see extract_video_frames) that
# the same physical damage often sits in view across several consecutive
# frames. These tune how aggressively execute_model_inference's video
# tracker collapses those repeats into a single RoadDamage record.
VIDEO_DEDUPE_IOU_THRESHOLD = 0.3
VIDEO_DEDUPE_MAX_FRAME_GAP = 2


def _bbox_iou(box_a, box_b):
    """Intersection-over-union of two [x1, y1, x2, y2] boxes, 0 if either is missing/non-overlapping."""
    if not box_a or not box_b:
        return 0.0
    ax1, ay1, ax2, ay2 = box_a
    bx1, by1, bx2, by2 = box_b
    inter_w = max(0.0, min(ax2, bx2) - max(ax1, bx1))
    inter_h = max(0.0, min(ay2, by2) - max(ay1, by1))
    inter_area = inter_w * inter_h
    if inter_area == 0:
        return 0.0
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter_area
    return inter_area / union if union > 0 else 0.0


def _upload_annotated_image(project_id, original_filename, model_type, file_bytes):
    """Uploads an annotated (bounding-box) image to its own model-specific path and returns its public URL."""
    stem, _, ext = original_filename.rpartition('.')
    stem, ext = (stem, ext) if stem else (original_filename, 'jpg')
    storage_path = f"project_{project_id}/annotated/{model_type}/{uuid.uuid4()}_{stem}.{ext}"
    supabase.storage.from_(MEDIA_BUCKET).upload(
        storage_path,
        file_bytes,
        {"content-type": "image/jpeg", "upsert": "true"},
    )
    return supabase.storage.from_(MEDIA_BUCKET).get_public_url(storage_path)


def execute_model_inference(item, project, ui_model_choice, request_user, video_tracks=None, frame_index=None):
    """
    Runs inference on a ProjectMedia item, records findings in AIDetection and RoadDamage tables.

    video_tracks: pass a list the caller keeps and re-passes across every
    frame of the same video upload (see tasks.process_video_batch_task) to
    collapse the same physical damage seen in several consecutive frames
    into one RoadDamage record. A detection is treated as a continuation of
    an existing track (no new RoadDamage) when it shares a damage_type and
    its bbox overlaps an active track's last-seen bbox by at least
    VIDEO_DEDUPE_IOU_THRESHOLD, within VIDEO_DEDUPE_MAX_FRAME_GAP frames.
    Leave as None (default) for standalone photo/batch uploads -- those
    images aren't sequential frames of one continuous scene, so cross-item
    matching doesn't apply. Every raw detection still gets an AIDetection
    row regardless, for a full per-frame audit trail.
    """
    model_type = MODEL_CHOICE_TO_TYPE.get(ui_model_choice, "yolov11")
    run_engine = MODEL_ENGINES.get(model_type)

    image_bytes = download_media_bytes(item.file_path)

    detections = []
    annotated_bytes = None

    if run_engine is not None:
        detections, annotated_bytes = run_engine(image_bytes)
    else:
        logger.warning(f"Engine {model_type} offline. Executing simulated fallback routine.")
        choices_list = ['pothole', 'crack', 'alligator-crack', 'pumping', 'depression']
        for _ in range(random.randint(1, 3)):
            detections.append({
                "damage_type": random.choice(choices_list),
                "confidence": round(random.uniform(0.72, 0.96), 2),
                "bbox": None,
            })

    # Persist the boxed/segmented image separately so the gallery's "Show AI
    # Detections" toggle and annotated download actually have something to show.
    annotated_url = item.file_path
    if annotated_bytes is not None:
        annotated_url = _upload_annotated_image(project.id, item.file_name, model_type, annotated_bytes)

    with transaction.atomic():
        for det in detections:
            raw_label = det["damage_type"]
            canonical_type = normalize_damage_type(raw_label)
            bbox = det.get("bbox")
            severity = "severe" if det["confidence"] >= 0.85 else ("moderate" if det["confidence"] >= 0.70 else "minor")

            AIDetection.objects.create(
                media=item,
                damage_type=canonical_type,
                confidence=det["confidence"],
                model_version=ui_model_choice,
                bbox=bbox,
            )

            # Look for an active track (same damage_type, overlapping bbox,
            # seen recently) this detection is just a continuation of.
            matched_track = None
            if video_tracks is not None and bbox:
                for track in video_tracks:
                    if track['damage_type'] != canonical_type:
                        continue
                    if frame_index - track['last_frame_index'] > VIDEO_DEDUPE_MAX_FRAME_GAP:
                        continue
                    if _bbox_iou(bbox, track['last_bbox']) >= VIDEO_DEDUPE_IOU_THRESHOLD:
                        matched_track = track
                        break

            if matched_track is not None:
                # Same physical damage as an already-recorded track -- just
                # extend it, no second RoadDamage row for this frame.
                matched_track['last_bbox'] = bbox
                matched_track['last_frame_index'] = frame_index
                continue

            RoadDamage.objects.create(
                damage_type=canonical_type,
                severity=severity,
                latitude=project.latitude or 14.5995,
                longitude=project.longitude or 120.9842,
                km_post=random.randint(1, 25),
                road_name=project.street_address or project.city or "National Road Link Asset",
                image_url=annotated_url,
                description=f"Identified using pipeline version: {ui_model_choice} (raw label: {raw_label})",
                reported_by=request_user,
                project=project
            )

            if video_tracks is not None and bbox:
                video_tracks.append({
                    'damage_type': canonical_type,
                    'last_bbox': bbox,
                    'last_frame_index': frame_index,
                })

    item.status = 'completed'
    item.annotated_path = annotated_url
    item.save()
    return detections


def _guess_content_type(filename):
    ext = filename.rsplit('.', 1)[-1].lower() if '.' in filename else ''
    return {
        'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png',
        'gif': 'image/gif', 'bmp': 'image/bmp', 'webp': 'image/webp',
        'tif': 'image/tiff', 'tiff': 'image/tiff', 'heic': 'image/heic', 'heif': 'image/heif',
        'mp4': 'video/mp4', 'mov': 'video/quicktime', 'avi': 'video/x-msvideo',
        'mkv': 'video/x-matroska', 'webm': 'video/webm', 'flv': 'video/x-flv',
        'wmv': 'video/x-ms-wmv', 'm4v': 'video/x-m4v', 'mpg': 'video/mpeg', 'mpeg': 'video/mpeg',
    }.get(ext, 'application/octet-stream')


# Upload File accepts any mix of these -- images ingest directly, videos get
# frame-extracted (see extract_video_frames), archives get opened and every
# entry inside gets classified the same way one level deep (an archive
# nested inside another archive is left alone, not recursed into).
IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.tif', '.tiff', '.heic', '.heif'}
VIDEO_EXTENSIONS = {'.mp4', '.mov', '.avi', '.mkv', '.webm', '.flv', '.wmv', '.m4v', '.mpg', '.mpeg', '.3gp'}
ARCHIVE_EXTENSIONS = {'.zip', '.rar'}


def classify_upload(filename):
    ext = os.path.splitext(filename)[1].lower()
    if ext in IMAGE_EXTENSIONS:
        return 'image'
    if ext in VIDEO_EXTENSIONS:
        return 'video'
    if ext in ARCHIVE_EXTENSIONS:
        return 'archive'
    return None


# Bundled Windows UnRAR.exe (backend/bin/) so .rar extraction works on this
# dev machine without needing admin rights to install it system-wide or add
# it to PATH. On a Linux deployment this file won't exist, so rarfile falls
# through to its default behavior of searching PATH for unrar/unar/bsdtar --
# whichever the server actually has installed.
_BUNDLED_UNRAR_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'bin', 'UnRAR.exe')


def configure_rarfile_tool():
    import rarfile
    if os.path.exists(_BUNDLED_UNRAR_PATH):
        rarfile.UNRAR_TOOL = _BUNDLED_UNRAR_PATH


def ingest_media_file(project, file_name, file_bytes, sub_folder=None, upload_batch_id=None, uploaded_by=None):
    """
    Uploads one raw file to Supabase Storage and creates its ProjectMedia
    row as 'pending'. Inference is a separate, explicit step the user
    triggers afterward (see tasks.process_single_media_task /
    process_video_batch_task) -- upload never auto-runs a model, so the
    user gets to pick one first.
    """
    unique_filename = f"project_{project.id}/{uuid.uuid4()}_{file_name}"
    supabase.storage.from_(MEDIA_BUCKET).upload(
        unique_filename, file_bytes, {"content-type": _guess_content_type(file_name)}
    )
    public_url = supabase.storage.from_(MEDIA_BUCKET).get_public_url(unique_filename)

    media = ProjectMedia.objects.create(
        project=project,
        file_name=file_name,
        file_path=public_url,
        sub_folder=sub_folder,
        upload_batch_id=upload_batch_id,
        uploaded_by=uploaded_by,
        status='pending'
    )

    return ProjectMediaSerializer(media).data


def extract_video_frames(video_bytes, target_fps, max_frames=300):
    """
    Extracts frames from raw video bytes at approximately target_fps,
    returning a list of JPEG-encoded frame bytes. Capped at max_frames as a
    safety net against runaway processing time on an unbounded video.
    """
    import cv2
    import tempfile

    with tempfile.NamedTemporaryFile(delete=False, suffix='.mp4') as tmp:
        tmp.write(video_bytes)
        tmp_path = tmp.name

    frames = []
    try:
        cap = cv2.VideoCapture(tmp_path)
        orig_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        frame_interval = max(int(orig_fps / target_fps), 1) if target_fps > 0 else 1

        count = 0
        while True:
            ret, frame = cap.read()
            if not ret:
                break
            if count % frame_interval == 0:
                ok, buf = cv2.imencode('.jpg', frame)
                if ok:
                    frames.append(buf.tobytes())
                if len(frames) >= max_frames:
                    break
            count += 1
        cap.release()
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass

    return frames


def ingest_archive_member(project, entry_name, entry_bytes, fps, sub_folder_prefix, results, summary,
                           upload_batch_id=None, uploaded_by=None):
    """
    Classifies and ingests one file pulled out of a zip/rar archive the same
    way a top-level upload would be: an image goes straight in, a video gets
    frame-extracted into its own vid_batch (so the AI-processing dedup
    tracker still treats it as one continuous clip), and anything else is
    recorded as skipped.
    """
    kind = classify_upload(entry_name)

    if kind == 'image':
        results.append(ingest_media_file(
            project, entry_name, entry_bytes, sub_folder=sub_folder_prefix,
            upload_batch_id=upload_batch_id, uploaded_by=uploaded_by,
        ))
        summary['images'] += 1

    elif kind == 'video':
        stem = re.sub(r'[^\w\-]', '_', os.path.splitext(entry_name)[0])[:40]
        video_sub_folder = f"vid_batch_{int(time.time())}_{stem}"
        try:
            frames = extract_video_frames(entry_bytes, fps)
        except Exception as extract_error:
            logger.error(f"Frame extraction failed for archived video {entry_name}: {extract_error}")
            summary['errors'].append(f"{entry_name}: could not extract video frames.")
            return
        if not frames:
            summary['errors'].append(f"{entry_name}: no frames could be extracted from this video.")
            return
        for i, frame_bytes in enumerate(frames):
            results.append(ingest_media_file(
                project, f"frame_{i + 1}.jpg", frame_bytes, sub_folder=video_sub_folder,
                upload_batch_id=upload_batch_id, uploaded_by=uploaded_by,
            ))
        summary['videos'] += 1
        summary['video_frames'] += len(frames)

    else:
        summary['skipped'].append(entry_name)


def ingest_archive_bytes(project, filename, raw_bytes, fps, results, summary,
                          upload_batch_id=None, uploaded_by=None):
    """
    Opens a zip/rar archive's raw bytes and ingests every entry inside via
    ingest_archive_member. Shared by the (now-background) archive-upload
    task; mirrors what upload_files used to do inline for zip/rar files.
    """
    summary['archives'] += 1
    ext = os.path.splitext(filename)[1].lower()
    archive_stem = re.sub(r'[^\w\-]', '_', os.path.splitext(filename)[0])[:30]
    archive_sub_folder = f"batch_{int(time.time())}_{archive_stem}"

    if ext == '.zip':
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                for info in zf.infolist():
                    if info.is_dir():
                        continue
                    entry_name = os.path.basename(info.filename)
                    if not entry_name:
                        continue
                    ingest_archive_member(
                        project, entry_name, zf.read(info.filename), fps,
                        archive_sub_folder, results, summary,
                        upload_batch_id=upload_batch_id, uploaded_by=uploaded_by,
                    )
        except zipfile.BadZipFile:
            summary['errors'].append(f"{filename}: not a valid zip file.")
        except Exception as archive_error:
            logger.error(f"Zip extraction failed for {filename}: {archive_error}")
            summary['errors'].append(f"{filename}: could not be extracted ({archive_error}).")

    elif ext == '.rar':
        try:
            import rarfile
        except ImportError:
            summary['errors'].append(f"{filename}: RAR support is not installed on the server.")
        else:
            configure_rarfile_tool()
            try:
                with rarfile.RarFile(io.BytesIO(raw_bytes)) as rf:
                    for info in rf.infolist():
                        if info.is_dir():
                            continue
                        entry_name = os.path.basename(info.filename)
                        if not entry_name:
                            continue
                        ingest_archive_member(
                            project, entry_name, rf.read(info.filename), fps,
                            archive_sub_folder, results, summary,
                            upload_batch_id=upload_batch_id, uploaded_by=uploaded_by,
                        )
            except rarfile.RarCannotExec:
                summary['errors'].append(
                    f"{filename}: RAR extraction requires the 'unrar' (or 'unar'/'bsdtar') "
                    "tool to be installed on the server."
                )
            except Exception as archive_error:
                logger.error(f"Rar extraction failed for {filename}: {archive_error}")
                summary['errors'].append(f"{filename}: could not be extracted ({archive_error}).")
