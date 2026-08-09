"""
Database Models for DPWH RCMED Application
Tracks System User Identities, Geotagged Anomaly Records, and AI Infrastructure Project Matrices
"""

from django.db import models
from django.contrib.auth.models import AbstractUser
from django.core.validators import validate_email
from django.utils import timezone
from django.conf import settings

# ==========================================================================
# IDENTITY AND PROFILE ACCESS SCHEMAS
# ==========================================================================

class CustomUser(AbstractUser):
    """
    Extended User model for RCMED application.
    Stores user authentication credentials and specialized profile metadata fields.
    """
    username = models.CharField(
        max_length=150,
        unique=True,
        help_text='Required. 150 characters or fewer. Letters, digits and @/./+/-/_ only.'
    )
    email = models.EmailField(
        unique=True,
        validators=[validate_email],
        help_text='Required. Valid email address.'
    )
    first_name = models.CharField(
        max_length=150,
        help_text='Required. First name of the user.'
    )
    last_name = models.CharField(
        max_length=150,
        help_text='Required. Last name of the user.'
    )
    
    company = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        help_text='Optional. Company or organization name.'
    )
    department = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        help_text='Optional. Department within organization.'
    )
    role = models.CharField(
        max_length=20,
        choices=[
            ('admin', 'Administrator'),
            ('user', 'Regular User'),
        ],
        default='user',
        help_text='User role for access control management.'
    )
    
    created_at = models.DateTimeField(
        auto_now_add=True,
        help_text='Timestamp when user was created.'
    )
    updated_at = models.DateTimeField(
        auto_now=True,
        help_text='Timestamp when user was last updated.'
    )
    
    is_active = models.BooleanField(
        default=True,
        help_text='Designates whether this user should be treated as active.'
    )
    
    class Meta:
        db_table = 'users'
        ordering = ['-created_at']
        verbose_name = 'User'
        verbose_name_plural = 'Users'
        indexes = [
            models.Index(fields=['email']),
            models.Index(fields=['username']),
            models.Index(fields=['role']),
            models.Index(fields=['created_at']),
        ]

    def __str__(self):
        return f"{self.username} ({self.email})"
        
    @property
    def full_name(self):
        """Returns the complete combined name of the target account profile"""
        return f"{self.first_name} {self.last_name}".strip()


# ==========================================================================
# GEOSPATIAL VECTOR MAP PLOT SCHEMAS
# ==========================================================================

class RoadDamage(models.Model):
    """
    Model for storing road damage records evaluated dynamically or flagged by AI.
    """
    DAMAGE_TYPES = [
        ('pothole', 'Pothole'),
        ('crack', 'Crack'),
        ('alligator-crack', 'Alligator Crack'),
        ('pumping', 'Pumping'),
        ('depression', 'Depression'),
    ]
    
    SEVERITY_LEVELS = [
        ('minor', 'Minor'),
        ('moderate', 'Moderate'),
        ('severe', 'Severe'),
    ]
    
    damage_type = models.CharField(
        max_length=50,
        choices=DAMAGE_TYPES,
        help_text='Type of road damage detected.'
    )
    severity = models.CharField(
        max_length=20,
        choices=SEVERITY_LEVELS,
        help_text='Severity level of the damage.'
    )
    
    latitude = models.DecimalField(
        max_digits=10,
        decimal_places=7,
        help_text='GPS latitude coordinate.'
    )
    longitude = models.DecimalField(
        max_digits=10,
        decimal_places=7,
        help_text='GPS longitude coordinate.'
    )
    km_post = models.DecimalField(
        max_digits=8,
        decimal_places=2,
        help_text='Kilometer post along the road.'
    )
    road_name = models.CharField(
        max_length=255,
        help_text='Name of the road where damage was detected.'
    )
    
    image_url = models.URLField(
        max_length=500,
        help_text='URL to the damage image stored in cloud storage.'
    )
    description = models.TextField(
        blank=True,
        help_text='Optional description or notes about the damage.'
    )
    
    reported_by = models.ForeignKey(
        CustomUser,
        on_delete=models.SET_NULL,
        null=True,
        related_name='reported_damages',
        help_text='User who reported or uploaded this damage.'
    )
    project = models.ForeignKey(
        'Project',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='road_damages',
        help_text='Project this damage was detected in. Deleting the project deletes this record too.'
    )
    reported_date = models.DateTimeField(
        auto_now_add=True,
        help_text='Date and time when damage was reported.'
    )
    updated_date = models.DateTimeField(
        auto_now=True,
        help_text='Date and time when record was last updated.'
    )
    
    is_repaired = models.BooleanField(
        default=False,
        help_text='Whether the damage has been repaired.'
    )
    repair_date = models.DateTimeField(
        null=True,
        blank=True,
        help_text='Date when damage was repaired.'
    )
    
    class Meta:
        db_table = 'road_damages'
        ordering = ['-reported_date']
        verbose_name = 'Road Damage'
        verbose_name_plural = 'Road Damages'
        indexes = [
            models.Index(fields=['damage_type']),
            models.Index(fields=['severity']),
            models.Index(fields=['road_name']),
            models.Index(fields=['km_post']),
            models.Index(fields=['reported_date']),
            models.Index(fields=['is_repaired']),
        ]

    def __str__(self):
        return f"{self.get_damage_type_display()} - {self.road_name} (KM {self.km_post})"


# ==========================================================================
# ADMINISTRATIVE DATA AUDITS SCHEMAS
# ==========================================================================

class Report(models.Model):
    """
    Model for tracking generated analytical audits and exported data spreadsheet formats.
    """
    REPORT_FORMATS = [
        ('pdf', 'PDF Document'),
        ('excel', 'Excel Spreadsheet'),
        ('csv', 'CSV File'),
    ]
    
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('processing', 'Processing'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
    ]
    
    title = models.CharField(
        max_length=255,
        help_text='Title or name of the report.'
    )
    format = models.CharField(
        max_length=10,
        choices=REPORT_FORMATS,
        help_text='Output format of the report.'
    )
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='pending',
        help_text='Current status of report generation.'
    )
    
    file_url = models.URLField(
        max_length=500,
        null=True,
        blank=True,
        help_text='URL to the generated report file.'
    )
    file_size = models.IntegerField(
        null=True,
        blank=True,
        help_text='Size of generated file in bytes.'
    )
    filters = models.JSONField(
        default=dict,
        help_text='Dynamic frontend configuration parameters tracked as json logs.'
    )
    
    generated_by = models.ForeignKey(
        CustomUser,
        on_delete=models.CASCADE,
        related_name='generated_reports',
        help_text='User who requested report creation.',
        db_column='generated_by',  # live table's FK column is 'generated_by', not Django's default 'generated_by_id'
    )
    created_at = models.DateTimeField(
        auto_now_add=True,
        help_text='When report generation was requested.'
    )
    completed_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text='When report generation was completed.'
    )
    
    class Meta:
        db_table = 'reports'
        ordering = ['-created_at']
        verbose_name = 'Report'
        verbose_name_plural = 'Reports'
        indexes = [
            models.Index(fields=['status']),
            models.Index(fields=['generated_by']),
            models.Index(fields=['created_at']),
        ]

    def __str__(self):
        return f"{self.title} ({self.get_format_display()}) - {self.get_status_display()}"


# ==========================================================================
# MULTI-PROJECT WORKSPACE LIFECYCLE SCHEMAS (WITH LOCAL RESTRUCTURE)
# ==========================================================================

class Project(models.Model):
    """
    Database table for tracking DPWH-RCMED infrastructure project folders
    with full regional breakdown metrics.
    """
    name = models.CharField(
        max_length=255, 
        help_text="Project Folder Title Label"
    )
    
    # RESTORED CORES MATCHING ORIGINAL FRONTEND LAYOUT ELEMENTS
    region = models.CharField(
        max_length=150, 
        blank=True, 
        null=True, 
        help_text="Administrative Region (e.g., NCR)"
    )
    city = models.CharField(
        max_length=150, 
        blank=True, 
        null=True, 
        help_text="Target City / Municipality Location (e.g., Manila)"
    )
    street_address = models.CharField(
        max_length=255, 
        blank=True, 
        null=True, 
        help_text="Street Address details"
    )
    
    latitude = models.DecimalField(
        max_digits=10, 
        decimal_places=7, 
        blank=True, 
        null=True,
        help_text="GPS Latitude tracking coordinate"
    )
    longitude = models.DecimalField(
        max_digits=10, 
        decimal_places=7, 
        blank=True, 
        null=True,
        help_text="GPS Longitude tracking coordinate"
    )
    
    created_at = models.DateTimeField(auto_now_add=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        on_delete=models.CASCADE, 
        related_name='projects'
    )

    class Meta:
        db_table = 'projects'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.name} - {self.city or 'No City'}, {self.region or 'No Region'}"


class ProjectMedia(models.Model):
    """
    Database table tracking inspection images or videos uploaded to a specific project workspace.
    """
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('processing', 'Processing'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
    ]

    project = models.ForeignKey(
        Project, 
        on_delete=models.CASCADE, 
        related_name='media_files'
    )
    file_name = models.CharField(max_length=255)
    file_path = models.URLField(
        max_length=500, 
        help_text="URL pointing straight to raw Supabase cloud storage file payloads"
    )
    annotated_path = models.URLField(
        max_length=500, 
        blank=True, 
        null=True, 
        help_text="URL pointing directly to computer vision visual marker box imagery outputs"
    )
    sub_folder = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        help_text="Directory string allowing frame-by-frame batched video ingestion grouping."
    )
    upload_batch_id = models.CharField(
        max_length=64,
        blank=True,
        null=True,
        db_index=True,
        help_text="Shared by every file from one upload submission (distinct from sub_folder, "
                   "which groups a single video/archive's own extracted frames)."
    )
    uploaded_by = models.ForeignKey(
        CustomUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='uploaded_media',
        help_text="Who submitted this upload -- different users can upload into the same project."
    )
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='pending'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'project_media'

    def __str__(self):
        return f"{self.file_name} [{self.status}] - Project ID: {self.project_id}"


class AIDetection(models.Model):
    """
    Database table logging individual pavement distress anomalies flagged by your live deep learning models.
    """
    media = models.ForeignKey(
        ProjectMedia, 
        on_delete=models.CASCADE, 
        related_name='detections'
    )
    damage_type = models.CharField(max_length=100)
    confidence = models.FloatField()
    model_version = models.CharField(max_length=100)
    bbox = models.JSONField(
        blank=True, 
        null=True, 
        help_text="JSON payload containing bounding box coordinates [x1, y1, x2, y2]."
    )
    detected_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'ai_detections'

    def __str__(self):
        return f"{self.damage_type} ({(self.confidence * 100):.1f}%) - Media ID: {self.media_id}"