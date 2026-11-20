import re
import time
import logging
import uuid
import base64
from datetime import timedelta

from rest_framework import status, viewsets, permissions
from rest_framework.decorators import api_view, permission_classes, action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.exceptions import TokenError

from django.contrib.auth import authenticate
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError
from django.utils.http import urlsafe_base64_encode, urlsafe_base64_decode
from django.utils.encoding import force_bytes, force_str
from django.utils import timezone
from django.core.mail import send_mail
from django.conf import settings
from django.db.models import Count
from rest_framework.parsers import MultiPartParser, FormParser

from celery.result import AsyncResult

from .report_generation import generate_csv, generate_excel, generate_pdf
from . import tasks
from .media_processing import MEDIA_BUCKET, supabase, classify_upload, ingest_media_file

# Import core models and serializing schemas
from .models import CustomUser, RoadDamage, Report, Project, ProjectMedia, AIDetection
from .serializers import (
    UserRegistrationSerializer,
    UserSerializer,
    RoadDamageSerializer,
    ReportSerializer,
    ProjectSerializer,
)

logger = logging.getLogger(__name__)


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
    except TokenError:
        # Already expired/blacklisted/malformed -- nothing left to revoke.
        return Response({'success': False, 'error': 'Invalid or expired refresh token'}, status=status.HTTP_400_BAD_REQUEST)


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

    # Matches the "frame_{n}.jpg" naming extract_video_frames gives each
    # extracted frame, so batches can be replayed in the order they
    # occurred in the source video regardless of query/upload order.
    FRAME_INDEX_RE = re.compile(r'frame_(\d+)\.')

    def post(self, request, project_id):
        """
        Queues AI inference for every pending/failed media item instead of
        running it inline -- this used to block the request for the whole
        batch (a few hundred milliseconds per image adds up fast over a
        real batch or video). Returns immediately with the Celery task ids;
        the frontend polls GET .../task-status/ until they're all done.
        """
        ui_model_choice = request.data.get('model', 'YOLOv11 - Road Damage (Detection)')

        try:
            Project.objects.get(id=project_id)
        except Project.DoesNotExist:
            return Response({'success': False, 'error': 'Target project folder directory not found.'}, status=status.HTTP_404_NOT_FOUND)

        target_files = list(ProjectMedia.objects.filter(project_id=project_id, status__in=['pending', 'failed']))
        if not target_files:
            return Response({'success': True, 'task_ids': [], 'queued_count': 0}, status=status.HTTP_200_OK)

        # Video-extracted frames get replayed in original frame order through
        # a shared IoU tracker per video -- one Celery task per video, which
        # processes its own frames sequentially inside itself, so the same
        # physical damage seen across several consecutive frames still only
        # produces one RoadDamage record (see
        # media_processing.execute_model_inference's video_tracks param).
        # Standalone photos each get their own task instead, so Celery can
        # run several of them in parallel across workers -- that's the
        # actual speedup for a big batch of plain photos.
        video_batches = {}
        standalone_items = []
        for item in target_files:
            if item.sub_folder and item.sub_folder.startswith('vid_batch_'):
                video_batches.setdefault(item.sub_folder, []).append(item)
            else:
                standalone_items.append(item)

        task_ids = []

        for item in standalone_items:
            item.status = 'processing'
            item.save()
            task = tasks.process_single_media_task.delay(item.id, ui_model_choice, request.user.id)
            task_ids.append(task.id)

        for items in video_batches.values():
            items.sort(key=self._frame_number)
            ProjectMedia.objects.filter(id__in=[i.id for i in items]).update(status='processing')
            task = tasks.process_video_batch_task.delay([i.id for i in items], ui_model_choice, request.user.id)
            task_ids.append(task.id)

        return Response(
            {'success': True, 'task_ids': task_ids, 'queued_count': len(target_files)},
            status=status.HTTP_200_OK,
        )

    @classmethod
    def _frame_number(cls, media_item):
        match = cls.FRAME_INDEX_RE.search(media_item.file_name)
        return int(match.group(1)) if match else media_item.id


class DeleteProjectMediaView(APIView):
    """
    Bulk-deletes selected media items (and their AIDetection children, via
    cascade) from a project's gallery. Admin-only, same as project deletion --
    this doesn't touch the underlying Supabase storage files, matching how
    project deletion doesn't either.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, project_id):
        if request.user.role != 'admin':
            return Response({'success': False, 'error': 'Admin access required to delete media.'}, status=status.HTTP_403_FORBIDDEN)

        media_ids = request.data.get('media_ids') or []
        if not media_ids:
            return Response({'success': False, 'error': 'No media selected.'}, status=status.HTTP_400_BAD_REQUEST)

        deleted_count, _ = ProjectMedia.objects.filter(project_id=project_id, id__in=media_ids).delete()
        return Response({'success': True, 'deleted_count': deleted_count}, status=status.HTTP_200_OK)


# ==========================================================================
# EXTRACTION AND STANDARD LAYER CONTROLLERS
# ==========================================================================

class IsAdminRoleOrReadOnly(permissions.BasePermission):
    """
    Any authenticated user may read; only role == 'admin' may create, edit or
    delete. Matches how project/media/report deletion is already admin-only.
    """
    message = 'Admin access required to modify damage records.'

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in permissions.SAFE_METHODS:
            return True
        return request.user.role == 'admin'


class RoadDamageViewSet(viewsets.ModelViewSet):
    """
    Damage records are created by the AI pipeline (media_processing, via the
    ORM, not this API) -- the frontend only reads them. Writes through the
    API are therefore admin-only, so a regular account can't edit or delete
    detections that other users' reports depend on.
    """
    queryset = RoadDamage.objects.all()
    serializer_class = RoadDamageSerializer
    permission_classes = [IsAdminRoleOrReadOnly]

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

    for field in ['first_name', 'last_name', 'username', 'email', 'role', 'company', 'department', 'is_active']:
        if field in data:
            setattr(target, field, data[field])

    if data.get('password'):
        target.set_password(data['password'])

    try:
        # username is validated now that it's editable (see field list above)
        # -- full_clean enforces the same uniqueness/format rules as account
        # creation, and login is email-based (see login_user) so this can't
        # lock anyone out of signing in, only change their displayed handle.
        target.full_clean()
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
    def upload_files(self, request, pk=None):
        """
        Unified upload endpoint: accepts any mix of images, videos, and
        zip/rar archives together under the 'file' field, in one request.

        Images are small and fast, so they're ingested directly and are
        already in the response's 'media' list by the time it returns.
        Videos and archives go through a Celery worker instead: the raw
        file is staged to a temp Supabase path (one quick upload) and a
        background task does the actual frame/archive extraction, so a
        long video or a big archive can't block this request or time out
        the browser. Their ids come back in 'task_ids' -- the frontend
        polls GET .../task-status/?ids=... until they're all done, then
        merges each task's result in with the immediate ones.

        No inference runs here either way -- the frontend follows up with
        a model choice via ProcessPendingMediaView (POST .../run-ai/) once
        everything has finished ingesting.
        """
        project = self.get_object()
        files = request.FILES.getlist('file')

        if not files:
            return Response({'error': 'No file provided'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            fps = float(request.data.get('fps', 1.0))
        except (TypeError, ValueError):
            fps = 1.0
        fps = max(fps, 0.1)

        results = []
        summary = {'images': 0, 'skipped': []}
        is_batch = len(files) > 1
        image_sub_folder = f"batch_{int(time.time())}" if is_batch else None
        task_ids = []

        # Every submission -- one file or many, images/videos/archives mixed
        # together -- gets its own id, so the gallery can group and filter by
        # "everything from this Upload File click" regardless of how it was
        # processed. Distinct from sub_folder above, which is an internal
        # grouping the AI pipeline uses for a single video/archive's own
        # extracted frames, not something the gallery shows directly.
        upload_batch_id = str(uuid.uuid4())

        for f in files:
            kind = classify_upload(f.name)

            if kind == 'image':
                results.append(ingest_media_file(
                    project, f.name, f.read(), sub_folder=image_sub_folder,
                    upload_batch_id=upload_batch_id, uploaded_by=request.user,
                ))
                summary['images'] += 1

            elif kind in ('video', 'archive'):
                staging_path = f"project_{project.id}/_uploads/{uuid.uuid4()}_{f.name}"
                supabase.storage.from_(MEDIA_BUCKET).upload(
                    staging_path, f.read(), {"content-type": "application/octet-stream"},
                )
                task = tasks.ingest_upload_task.delay(
                    project.id, staging_path, f.name, fps, kind,
                    upload_batch_id=upload_batch_id, user_id=request.user.id,
                )
                task_ids.append(task.id)

            else:
                summary['skipped'].append(f.name)

        return Response(
            {
                'batch': is_batch or bool(task_ids),
                'count': len(results),
                'media': results,
                'summary': summary,
                'task_ids': task_ids,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=['get'], url_path='task-status')
    def task_status(self, request, pk=None):
        """
        Polls one or more Celery task ids (?ids=a,b,c) from an upload_files
        or run-ai call. Once every task has finished, merges their results
        together into the same {'media': [...], 'summary': {...}} /
        {'processed_count': N} shapes those endpoints used to return
        synchronously, so the frontend can treat "done polling" the same
        way it treated the old immediate response.
        """
        ids = [t for t in request.query_params.get('ids', '').split(',') if t]
        if not ids:
            return Response({'error': 'ids query param is required'}, status=status.HTTP_400_BAD_REQUEST)

        async_results = [AsyncResult(task_id) for task_id in ids]
        all_ready = all(r.ready() for r in async_results)

        if not all_ready:
            return Response({'ready': False})

        media = []
        summary = {'images': 0, 'videos': 0, 'video_frames': 0, 'archives': 0, 'skipped': [], 'errors': []}
        processed_count = 0
        failed_count = 0
        task_errors = []

        for r in async_results:
            if not r.successful():
                task_errors.append(str(r.result))
                continue
            result = r.result or {}
            if 'media' in result:
                media.extend(result.get('media') or [])
                for key in ('images', 'videos', 'video_frames', 'archives'):
                    summary[key] += result.get('summary', {}).get(key, 0)
                summary['skipped'].extend(result.get('summary', {}).get('skipped', []))
                summary['errors'].extend(result.get('summary', {}).get('errors', []))
            if 'processed_count' in result:
                processed_count += result.get('processed_count', 0)
                failed_count += result.get('failed_count', 0)

        return Response({
            'ready': True,
            'media': media,
            'summary': summary,
            'processed_count': processed_count,
            'failed_count': failed_count,
            'task_errors': task_errors,
        })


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