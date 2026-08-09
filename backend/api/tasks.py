"""
Celery tasks -- the background-worker side of upload ingestion and AI
inference. Each task is a thin wrapper around media_processing.py's actual
logic; the wrapping here is just what's needed to cross the
Celery/Redis boundary (look things up by id instead of holding model
instances, since task arguments get JSON-serialized).
"""
import os
import re
import time
import logging

from celery import shared_task

from .models import Project, ProjectMedia, CustomUser
from . import media_processing as mp

logger = logging.getLogger(__name__)


@shared_task
def ingest_upload_task(project_id, storage_path, original_filename, fps, kind, upload_batch_id=None, user_id=None):
    """
    Background half of an upload_files video/archive submission. The view
    already staged the raw file to storage_path (a temp key in the same
    Supabase bucket) so this task doesn't need the bytes passed through
    Redis -- it downloads them itself, does the slow part (frame
    extraction / archive extraction), then deletes the temp file.

    Returns the same {'media': [...], 'summary': {...}} shape upload_files
    used to return synchronously, so the frontend's task-status poll can
    treat a finished task exactly like the old inline response.
    """
    project = Project.objects.get(id=project_id)
    raw_bytes = mp.supabase.storage.from_(mp.MEDIA_BUCKET).download(storage_path)
    uploader = CustomUser.objects.filter(id=user_id).first() if user_id else None

    results = []
    summary = {'images': 0, 'videos': 0, 'video_frames': 0, 'archives': 0, 'skipped': [], 'errors': []}

    if kind == 'video':
        stem = re.sub(r'[^\w\-]', '_', os.path.splitext(original_filename)[0])[:40]
        video_sub_folder = f"vid_batch_{int(time.time())}_{stem}"
        try:
            frames = mp.extract_video_frames(raw_bytes, fps)
        except Exception as extract_error:
            logger.error(f"Frame extraction failed for {original_filename}: {extract_error}")
            summary['errors'].append(f"{original_filename}: could not extract video frames.")
            frames = []
        if not frames:
            if not summary['errors']:
                summary['errors'].append(f"{original_filename}: no frames could be extracted from this video.")
        else:
            for i, frame_bytes in enumerate(frames):
                results.append(mp.ingest_media_file(
                    project, f"frame_{i + 1}.jpg", frame_bytes, sub_folder=video_sub_folder,
                    upload_batch_id=upload_batch_id, uploaded_by=uploader,
                ))
            summary['videos'] += 1
            summary['video_frames'] += len(frames)

    elif kind == 'archive':
        mp.ingest_archive_bytes(
            project, original_filename, raw_bytes, fps, results, summary,
            upload_batch_id=upload_batch_id, uploaded_by=uploader,
        )

    try:
        mp.supabase.storage.from_(mp.MEDIA_BUCKET).remove([storage_path])
    except Exception as cleanup_error:
        logger.warning(f"Could not remove staged upload {storage_path}: {cleanup_error}")

    return {'media': results, 'summary': summary}


@shared_task
def process_single_media_task(media_id, model_choice, user_id):
    """Runs AI inference on one standalone ProjectMedia item (not part of a video batch)."""
    item = ProjectMedia.objects.get(id=media_id)
    project = item.project
    user = CustomUser.objects.filter(id=user_id).first()

    item.status = 'processing'
    item.save()

    try:
        mp.execute_model_inference(item, project, model_choice, user)
        return {'processed_count': 1, 'failed_count': 0}
    except Exception as file_exception:
        logger.error(f"Inference failure occurred on file ID {item.id}: {str(file_exception)}")
        item.status = 'failed'
        item.save()
        return {'processed_count': 0, 'failed_count': 1}


@shared_task
def process_video_batch_task(media_ids, model_choice, user_id):
    """
    Runs AI inference on every frame of one video, strictly in order, in a
    single task -- the dedup tracker that collapses the same physical
    damage across consecutive frames only works if frames are seen in
    their original sequence, so this can't be split into smaller parallel
    tasks the way standalone images can. Different videos still run in
    parallel with each other, each as their own task.
    """
    items = list(ProjectMedia.objects.filter(id__in=media_ids))
    items.sort(key=lambda m: media_ids.index(m.id))
    project = items[0].project if items else None
    user = CustomUser.objects.filter(id=user_id).first()

    processed_count = 0
    failed_count = 0
    video_tracks = []

    for frame_index, item in enumerate(items):
        item.status = 'processing'
        item.save()
        try:
            mp.execute_model_inference(
                item, project, model_choice, user,
                video_tracks=video_tracks, frame_index=frame_index,
            )
            processed_count += 1
        except Exception as file_exception:
            logger.error(f"Inference failure occurred on file ID {item.id}: {str(file_exception)}")
            item.status = 'failed'
            item.save()
            failed_count += 1

    return {'processed_count': processed_count, 'failed_count': failed_count}
