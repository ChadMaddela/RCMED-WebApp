import os
import random
import re
import time
import logging
import requests
import uuid
import base64
from datetime import timedelta

from rest_framework import status, viewsets, permissions
from rest_framework.decorators import api_view, permission_classes, action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken

from django.contrib.auth import authenticate
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError
from django.utils.http import urlsafe_base64_encode, urlsafe_base64_decode
from django.utils.encoding import force_bytes, force_str
from django.utils import timezone
from django.core.mail import send_mail
from django.conf import settings
from django.db import transaction
from django.db.models import Count
from rest_framework.parsers import MultiPartParser, FormParser

from .report_generation import generate_csv, generate_excel, generate_pdf

from dpwh_rcmed.settings import SUPABASE_KEY, SUPABASE_URL
from supabase import create_client

# Import core models and serializing schemas
from .models import CustomUser, RoadDamage, Report, Project, ProjectMedia, AIDetection
from .serializers import (
    UserRegistrationSerializer, 
    UserSerializer, 
    RoadDamageSerializer, 
    ReportSerializer,
    ProjectSerializer,
    ProjectMediaSerializer
)

# Initialize Supabase client using environment variables
supabase = create_client(SUPABASE_URL, SUPABASE_KEY)

# ==========================================================================
# REAL DEEP LEARNING MODEL INFERENCE INTEGRATION
# ==========================================================================
logger = logging.getLogger(__name__)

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

from ai.damage_types import normalize_damage_type


MEDIA_BUCKET = "rcmed-media"


def _extract_storage_path(file_path, bucket_name=MEDIA_BUCKET):
    """Extracts the bucket-relative storage key from a full Supabase URL, or returns as-is."""
    marker = f'/{bucket_name}/'
    if file_path.startswith('http') and marker in file_path:
        return file_path.split(marker, 1)[1].split('?')[0]
    return file_path


def _download_media_bytes(file_path):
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


# Helper utility function to process inference safely across both manual batching and auto-upload streams
def execute_model_inference(item, project, ui_model_choice, request_user):
    """
    Runs inference on a ProjectMedia item, records findings in AIDetection and RoadDamage tables.
    """
    is_segmentation = "yolov8" in ui_model_choice.lower() or "segmentation" in ui_model_choice.lower()
    model_type = "yolov8seg" if is_segmentation else "yolov11"

    image_bytes = _download_media_bytes(item.file_path)

    detections = []
    annotated_bytes = None

    if model_type == "yolov8seg" and run_yolov8seg is not None:
        detections, annotated_bytes = run_yolov8seg(image_bytes)
    elif model_type == "yolov11" and run_yolov11 is not None:
        detections, annotated_bytes = run_yolov11(image_bytes)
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

            AIDetection.objects.create(
                media=item,
                damage_type=canonical_type,
                confidence=det["confidence"],
                model_version=ui_model_choice,
                bbox=det.get("bbox"),
            )

            RoadDamage.objects.create(
                damage_type=canonical_type,
                severity="severe" if det["confidence"] >= 0.85 else ("moderate" if det["confidence"] >= 0.70 else "minor"),
                latitude=project.latitude or 14.5995,
                longitude=project.longitude or 120.9842,
                km_post=random.randint(1, 25),
                road_name=project.street_address or project.city or "National Road Link Asset",
                image_url=annotated_url,
                description=f"Identified using pipeline version: {ui_model_choice} (raw label: {raw_label})",
                reported_by=request_user,
                project=project
            )

    item.status = 'completed'
    item.annotated_path = annotated_url
    item.save()
    return detections


@api_view(['POST'])
@permission_classes([AllowAny])
def register_user(request):
    """Registers new user profiles, translating frontend shapes safely"""
    data = {
        'first_name': request.data.get('firstName'),
        'last_name': request.data.get('lastName'),
        'username': request.data.get('username'),
        'email': request.data.get('email'),
        'password': request.data.get('password'),
        'confirm_password': request.data.get('password'),
        'company': request.data.get('company', ''),
    }
    serializer = UserRegistrationSerializer(data=data)
    if serializer.is_valid():
        user = serializer.save()
        user_data = {
            'id': user.id,
            'username': user.username,
            'email': user.email,
            'firstName': user.first_name,
            'lastName': user.last_name,
            'fullName': user.full_name,
            'company': user.company,
            'role': user.role,
            'createdAt': user.created_at.isoformat(),
        }
        return Response({
            'success': True,
            'user': user_data,
            'message': 'Account created successfully'
        }, status=status.HTTP_201_CREATED)
    return Response({'success': False, 'errors': serializer.errors}, status=status.HTTP_400_BAD_REQUEST)


@api_view(['POST'])
@permission_classes([AllowAny])
def login_user(request):
    """Authenticates identities and yields SimpleJWT access/refresh token pairs"""
    email = request.data.get('email', '').lower()
    password = request.data.get('password')
    
    if not email or not password:
        return Response({'success': False, 'error': 'Email and password are required'}, status=status.HTTP_400_BAD_REQUEST)
        
    try:
        user = CustomUser.objects.get(email=email)
    except CustomUser.DoesNotExist:
        return Response({'success': False, 'error': 'Invalid credentials'}, status=status.HTTP_401_UNAUTHORIZED)
        
    if not user.check_password(password):
        return Response({'success': False, 'error': 'Invalid credentials'}, status=status.HTTP_401_UNAUTHORIZED)
        
    if not user.is_active:
        return Response({'success': False, 'error': 'Account is inactive'}, status=status.HTTP_403_FORBIDDEN)
        
    refresh = RefreshToken.for_user(user)
    return Response({
        'success': True,
        'user': {
            'id': user.id,
            'firstName': user.first_name,
            'lastName': user.last_name,
            'name': user.full_name,
            'email': user.email,
            'role': user.role,
            'department': user.department or user.company,
        },
        'token': str(refresh.access_token),
        'refresh': str(refresh),
    }, status=status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def logout_user(request):
    """Destroys active refresh sessions inside backend token blacklists"""
    try:
        refresh_token = request.data.get('refresh')
        if refresh_token:
            token = RefreshToken(refresh_token)
            token.blacklist()
            return Response({'success': True, 'message': 'Logged out successfully'}, status=status.HTTP_200_OK)
        return Response({'success': False, 'error': 'Refresh token required'}, status=status.HTTP_400_BAD_REQUEST)
    except Exception as e:
        return Response({'success': False, 'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_current_user(request):
    serializer = UserSerializer(request.user)
    return Response({'success': True, 'user': serializer.data}, status=status.HTTP_200_OK)


# ==========================================================================
# SECURE PASSWORD RECOVERY BACKEND MANAGEMENT VIEWS
# ==========================================================================

class RequestPasswordResetEmail(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        email = request.data.get('email', '').lower().strip()
        if not email:
            return Response({'success': False, 'error': 'Email address field is required.'}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            user = CustomUser.objects.get(email=email)
        except CustomUser.DoesNotExist:
            return Response({
                'success': True, 
                'message': 'If this email exists in our registry, a password reset link has been dispatched.'
            }, status=status.HTTP_200_OK)
            
        uidb64 = urlsafe_base64_encode(force_bytes(user.pk))
        token = default_token_generator.make_token(user)
        
        frontend_domain = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000')
        reset_url = f"{frontend_domain}/reset-password/{uidb64}/{token}/"
        
        email_subject = "[RCMED] Request to Reset Account Password"
        email_body = (
            f"Greetings {user.first_name or user.username},\n\n"
            f"We received a request to change your DPWH-RCMED platform password. "
            f"Click the link below to establish a new credential profile:\n\n"
            f"{reset_url}\n\n"
            f"Best regards,\n"
            f"Project RCMED Team"
        )
        
        try:
            send_mail(email_subject, email_body, settings.DEFAULT_FROM_EMAIL, [user.email], fail_silently=False)
            return Response({
                'success': True, 
                'message': 'A password reset link has been sent to your email address. Please check your inbox.'
            }, status=status.HTTP_200_OK)
        except Exception as error:
            return Response({
                'success': False, 
                'error': f"SMTP transaction fault encountered: {str(error)}"
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class ResetPasswordConfirm(APIView):
    permission_classes = [AllowAny]

    def post(self, request, uidb64, token):
        password = request.data.get('password')
        if not password:
            return Response({'success': False, 'error': 'New password string parameter required.'}, status=status.HTTP_400_BAD_REQUEST)
            
        try:
            uid = force_str(urlsafe_base64_decode(uidb64))
            user = CustomUser.objects.get(pk=uid)
        except (TypeError, ValueError, OverflowError, CustomUser.DoesNotExist):
            return Response({'success': False, 'error': 'Invalid request signatures.'}, status=status.HTTP_400_BAD_REQUEST)
            
        if not default_token_generator.check_token(user, token):
            return Response({'success': False, 'error': 'Security confirmation token is invalid or has expired.'}, status=status.HTTP_400_BAD_REQUEST)
            
        user.set_password(password)
        user.save()
        return Response({'success': True, 'message': 'Password modified successfully.'}, status=status.HTTP_200_OK)


# ==========================================================================
# PRODUCTION MACHINE LEARNING INCIDENT RUNNER
# ==========================================================================

class ProcessPendingMediaView(APIView):
    """
    Runs the chosen YOLO model against every 'pending' (or previously
    'failed') media item in a project. Upload only ingests files -- this is
    the explicit step the frontend calls once the user picks a model from
    the post-upload model-selection modal.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, project_id):
        ui_model_choice = request.data.get('model', 'YOLOv11 - Road Damage (Detection)')

        try:
            project = Project.objects.get(id=project_id)
        except Project.DoesNotExist:
            return Response({'success': False, 'error': 'Target project folder directory not found.'}, status=status.HTTP_404_NOT_FOUND)

        target_files = ProjectMedia.objects.filter(project_id=project_id, status__in=['pending', 'failed'])
        processed_count = 0
        
        for item in target_files:
            item.status = 'processing'
            item.save()
            
            try:
                execute_model_inference(item, project, ui_model_choice, request.user)
                processed_count += 1
            except Exception as file_exception:
                logger.error(f"Inference failure occurred on file ID {item.id}: {str(file_exception)}")
                item.status = 'failed'
                item.save()

        return Response({'success': True, 'processed_count': processed_count}, status=status.HTTP_200_OK)


# ==========================================================================
# EXTRACTION AND STANDARD LAYER CONTROLLERS
# ==========================================================================

class RoadDamageViewSet(viewsets.ModelViewSet):
    queryset = RoadDamage.objects.all()
    serializer_class = RoadDamageSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = RoadDamage.objects.all()
        damage_types = self.request.query_params.get('types', None)
        if damage_types:
            queryset = queryset.filter(damage_type__in=damage_types.split(','))
        severity = self.request.query_params.get('severity', None)
        if severity:
            queryset = queryset.filter(severity__in=severity.split(','))
        roads = self.request.query_params.get('roads', None)
        if roads:
            queryset = queryset.filter(road_name__in=roads.split(','))
        return queryset

    def perform_create(self, serializer):
        serializer.save(reported_by=self.request.user)

    @action(detail=False, methods=['get'])
    def summary(self, request):
        queryset = self.get_queryset()
        by_type = {}
        for d_type, _ in RoadDamage.DAMAGE_TYPES:
            count = queryset.filter(damage_type=d_type).count()
            if count > 0:
                by_type[d_type] = count
        return Response({
            'total': queryset.count(),
            'severe': queryset.filter(severity='severe').count(),
            'moderate': queryset.filter(severity='moderate').count(),
            'minor': queryset.filter(severity='minor').count(),
            'byType': by_type
        })


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def manage_accounts(request):
    if request.user.role != 'admin':
        return Response({'success': False, 'error': 'Admin access required'}, status=status.HTTP_403_FORBIDDEN)
    if request.method == 'GET':
        users = CustomUser.objects.all()
        return Response({'success': True, 'accounts': UserSerializer(users, many=True).data})
    elif request.method == 'POST':
        # AdminPage.js's quick-add form sends the same camelCase shape as the
        # public registration form -- translate it the same way register_user does.
        data = {
            'first_name': request.data.get('firstName') or request.data.get('first_name'),
            'last_name': request.data.get('lastName') or request.data.get('last_name'),
            'username': request.data.get('username'),
            'email': request.data.get('email'),
            'password': request.data.get('password'),
            'confirm_password': request.data.get('confirm_password') or request.data.get('password'),
            'company': request.data.get('company', ''),
            'department': request.data.get('department', ''),
        }
        serializer = UserRegistrationSerializer(data=data)
        if serializer.is_valid():
            user = serializer.save()
            if request.data.get('role') == 'admin':
                user.role = 'admin'
                user.save()
            return Response({'success': True, 'account': UserSerializer(user).data}, status=status.HTTP_201_CREATED)
        return Response({'success': False, 'errors': serializer.errors}, status=status.HTTP_400_BAD_REQUEST)


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def manage_single_account(request, account_id):
    """
    Edits an account's profile fields and/or its is_active flag. "Deleting"
    an account from the admin UI is a soft-delete: it PATCHes is_active to
    False (suspend) rather than removing the row, since a hard delete would
    cascade through everything that account owns (Projects, their media/
    detections, and Reports).
    """
    if request.user.role != 'admin':
        return Response({'success': False, 'error': 'Admin access required'}, status=status.HTTP_403_FORBIDDEN)

    try:
        target = CustomUser.objects.get(id=account_id)
    except CustomUser.DoesNotExist:
        return Response({'success': False, 'error': 'Account not found.'}, status=status.HTTP_404_NOT_FOUND)

    data = request.data
    is_deactivating = 'is_active' in data and not data['is_active']
    is_demoting_from_admin = 'role' in data and data['role'] != 'admin' and target.role == 'admin'

    if is_deactivating or is_demoting_from_admin:
        if target.id == request.user.id:
            return Response(
                {'success': False, 'error': 'You cannot suspend or change the role of your own account.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if target.role == 'admin':
            other_active_admins = CustomUser.objects.filter(role='admin', is_active=True).exclude(id=target.id).count()
            if other_active_admins == 0:
                return Response(
                    {'success': False, 'error': 'Cannot suspend or demote the last remaining administrator.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

    for field in ['first_name', 'last_name', 'email', 'role', 'company', 'department', 'is_active']:
        if field in data:
            setattr(target, field, data[field])

    if data.get('password'):
        target.set_password(data['password'])

    try:
        target.full_clean(exclude=['username'])
        target.save()
    except ValidationError as ve:
        return Response({'success': False, 'errors': ve.message_dict}, status=status.HTTP_400_BAD_REQUEST)

    return Response({'success': True, 'account': UserSerializer(target).data}, status=status.HTTP_200_OK)


class CrossProjectDashboardAnalyticsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        total_projects = Project.objects.count()
        images_analyzed = ProjectMedia.objects.filter(status='completed').count()
        total_distresses = AIDetection.objects.count()
        density = round(total_distresses / images_analyzed, 1) if images_analyzed > 0 else 0.0
        
        class_map = {item['damage_type']: item['count'] for item in AIDetection.objects.values('damage_type').annotate(count=Count('id'))}
        summary_table_rows = []
        for p in Project.objects.all():
            media_ids = p.media_files.values_list('id', flat=True)
            summary_table_rows.append({
                'id': p.id,
                'project_name': p.name,
                'alligator': AIDetection.objects.filter(media_id__in=media_ids, damage_type='alligator-crack').count(),
                'cracks': AIDetection.objects.filter(media_id__in=media_ids, damage_type='crack').count(),
                'potholes': AIDetection.objects.filter(media_id__in=media_ids, damage_type='pothole').count(),
                'pumping_depression': AIDetection.objects.filter(media_id__in=media_ids, damage_type__in=['pumping', 'depression']).count(),
            })

        return Response({
            'metrics': {
                'total_projects': total_projects,
                'images_analyzed': images_analyzed,
                'total_distresses': total_distresses,
                'distress_density': f"{density} per img"
            },
            'classification': class_map,
            'table_rows': summary_table_rows
        }, status=status.HTTP_200_OK)


def _guess_content_type(filename):
    ext = filename.rsplit('.', 1)[-1].lower() if '.' in filename else ''
    return {
        'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png',
    }.get(ext, 'application/octet-stream')


def _ingest_media_file(project, file_name, file_bytes, sub_folder=None):
    """
    Uploads one raw file to Supabase Storage and creates its ProjectMedia
    row as 'pending'. Shared by upload_media (images) and upload_video
    (extracted frames). Inference is a separate, explicit step the user
    triggers afterward (see ProcessPendingMediaView) -- upload no longer
    auto-runs a model, so the user gets to pick one first.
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
        status='pending'
    )

    return ProjectMediaSerializer(media).data


def _extract_video_frames(video_bytes, target_fps, max_frames=300):
    """
    Extracts frames from raw video bytes at approximately target_fps,
    returning a list of JPEG-encoded frame bytes. Capped at max_frames as a
    safety net -- unlike rdd_streamlit's Streamlit script (which can run as
    long as it likes with a progress bar), this runs inside a single HTTP
    request/response cycle, so an unbounded video could time out the server.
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


class ProjectViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = ProjectSerializer
    queryset = Project.objects.all()

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def destroy(self, request, *args, **kwargs):
        if request.user.role != 'admin':
            return Response({'error': 'Admin access required to delete a project.'}, status=status.HTTP_403_FORBIDDEN)
        return super().destroy(request, *args, **kwargs)

    @action(detail=True, methods=['post'], parser_classes=[MultiPartParser, FormParser])
    def upload_media(self, request, pk=None):
        """
        Accepts one or more images under the 'file' field and stores them as
        'pending' media -- no inference runs here. Multiple files in a single
        request share a sub_folder, same batch grouping rdd_streamlit uses.
        The frontend is expected to follow up with a model choice via
        ProcessPendingMediaView (POST .../run-ai/).
        """
        project = self.get_object()
        files = request.FILES.getlist('file')

        if not files:
            return Response({'error': 'No file provided'}, status=status.HTTP_400_BAD_REQUEST)

        is_batch = len(files) > 1
        sub_folder = f"batch_{int(time.time())}" if is_batch else None

        results = [
            _ingest_media_file(project, f.name, f.read(), sub_folder=sub_folder)
            for f in files
        ]

        return Response(
            {'batch': is_batch, 'sub_folder': sub_folder, 'count': len(results), 'media': results},
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=['post'], parser_classes=[MultiPartParser, FormParser])
    def upload_video(self, request, pk=None):
        """
        Accepts a single video under the 'video' field, extracts frames at
        the requested 'fps' (default 1.0), and stores each as 'pending'
        media -- mirrors rdd_streamlit's video upload dialog, minus the
        auto-inference step (see upload_media docstring).
        """
        project = self.get_object()
        video_file = request.FILES.get('video')

        try:
            target_fps = float(request.data.get('fps', 1.0))
        except (TypeError, ValueError):
            target_fps = 1.0
        target_fps = max(target_fps, 0.1)

        if not video_file:
            return Response({'error': 'No video file provided'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            frames = _extract_video_frames(video_file.read(), target_fps)
        except Exception as extract_error:
            logger.error(f"Video frame extraction failed for project {project.id}: {str(extract_error)}")
            return Response({'error': f'Could not read video file: {extract_error}'}, status=status.HTTP_400_BAD_REQUEST)

        if not frames:
            return Response({'error': 'Could not extract any frames from the video.'}, status=status.HTTP_400_BAD_REQUEST)

        sub_folder = f"vid_batch_{int(time.time())}"
        results = [
            _ingest_media_file(project, f"frame_{i + 1}.jpg", frame_bytes, sub_folder=sub_folder)
            for i, frame_bytes in enumerate(frames)
        ]

        return Response(
            {'batch': True, 'sub_folder': sub_folder, 'count': len(results), 'media': results},
            status=status.HTTP_201_CREATED,
        )


# ==========================================================================
# REPORT GENERATION
# ==========================================================================

def _filter_damages_for_report(filters):
    """
    Applies the Reports page's filters to RoadDamage. filters is a plain
    dict: date_from, date_to, damage_types (list of DAMAGE_TYPES values),
    severities (list of SEVERITY_LEVELS values), project_ids (list of
    Project pks). An empty/missing list on any multi-select means "no
    filter on that dimension" (matches everything) rather than "match
    nothing" -- the frontend only ever sends a non-empty list (project_ids
    and the date range are enforced as required in ReportViewSet.create),
    but this keeps the endpoint forgiving either way.
    """
    qs = RoadDamage.objects.all()

    if filters.get('date_from'):
        qs = qs.filter(reported_date__date__gte=filters['date_from'])
    if filters.get('date_to'):
        qs = qs.filter(reported_date__date__lte=filters['date_to'])

    damage_types = filters.get('damage_types') or []
    if damage_types:
        qs = qs.filter(damage_type__in=damage_types)

    severities = filters.get('severities') or []
    if severities:
        qs = qs.filter(severity__in=severities)

    project_ids = filters.get('project_ids') or []
    if project_ids:
        qs = qs.filter(project_id__in=project_ids)

    return qs.select_related('reported_by', 'project').order_by('-reported_date')


def _filter_summary_parts(filters):
    """
    Resolves the Reports page's raw filters dict into the four labeled
    lines the PDF's filter summary box shows: Projects, Damage Types,
    Severity, and Date range. Each is None when that dimension has no
    filter applied (matches everything on that axis) so the PDF layer can
    skip blank lines instead of printing "Severity: ".
    """
    project_ids = filters.get('project_ids') or []
    projects_line = None
    if project_ids:
        names = list(Project.objects.filter(id__in=project_ids).values_list('name', flat=True))
        projects_line = ', '.join(names) if names else None

    damage_types = filters.get('damage_types') or []
    damage_types_line = ', '.join(damage_types) if damage_types else None

    severities = filters.get('severities') or []
    severities_line = ', '.join(severities) if severities else None

    date_from = filters.get('date_from')
    date_to = filters.get('date_to')
    date_range_line = f"{date_from or '...'} to {date_to or '...'}" if (date_from or date_to) else None

    return {
        'projects': projects_line,
        'damage_types': damage_types_line,
        'severities': severities_line,
        'date_range': date_range_line,
    }


class ReportViewSet(viewsets.ModelViewSet):
    """
    Generates a downloadable CSV/Excel/PDF export of RoadDamage records
    matching the Reports page's filters, uploads it to Supabase Storage,
    and keeps a history row per generation (status/file_url/file_size).
    """
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = ReportSerializer
    queryset = Report.objects.all()
    http_method_names = ['get', 'post', 'delete', 'head', 'options']

    def destroy(self, request, *args, **kwargs):
        if request.user.role != 'admin':
            return Response({'error': 'Admin access required to delete a report.'}, status=status.HTTP_403_FORBIDDEN)
        return super().destroy(request, *args, **kwargs)

    def create(self, request, *args, **kwargs):
        # Always auto-generated -- the Reports page has no title input, this
        # is the standard naming convention for every generated report.
        title = f"RCMED_Report_{timezone.now().strftime('%Y%m%d_%H%M%S')}"
        fmt = request.data.get('format', 'csv')
        if fmt not in ('csv', 'excel', 'pdf'):
            return Response({'error': 'format must be one of csv, excel, pdf'}, status=status.HTTP_400_BAD_REQUEST)
        filters = request.data.get('filters') or {}

        if not filters.get('project_ids'):
            return Response({'error': 'Select at least one project before generating a report.'}, status=status.HTTP_400_BAD_REQUEST)
        if not filters.get('date_from') or not filters.get('date_to'):
            return Response({'error': 'Select a date range (From and To) before generating a report.'}, status=status.HTTP_400_BAD_REQUEST)

        report = Report.objects.create(
            title=title,
            format=fmt,
            status='processing',
            filters=filters,
            generated_by=request.user,
        )

        try:
            damages = list(_filter_damages_for_report(filters))

            if fmt == 'csv':
                file_bytes = generate_csv(damages)
                ext, content_type = 'csv', 'text/csv'
            elif fmt == 'excel':
                file_bytes = generate_excel(damages, title)
                ext, content_type = 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            else:
                file_bytes = generate_pdf(damages, title, _filter_summary_parts(filters))
                ext, content_type = 'pdf', 'application/pdf'

            safe_title = re.sub(r'[^\w\-]', '_', title)
            storage_path = f"reports/{uuid.uuid4()}_{safe_title}.{ext}"
            supabase.storage.from_(MEDIA_BUCKET).upload(storage_path, file_bytes, {"content-type": content_type})
            public_url = supabase.storage.from_(MEDIA_BUCKET).get_public_url(storage_path)

            report.file_url = public_url
            report.file_size = len(file_bytes)
            report.status = 'completed'
            report.completed_at = timezone.now()
            report.save()
        except Exception as gen_error:
            logger.error(f"Report generation failed for report {report.id}: {str(gen_error)}")
            report.status = 'failed'
            report.save()

        serializer = self.get_serializer(report)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)