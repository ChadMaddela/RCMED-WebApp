"""
serializers.py
Serializer definitions mapping RCMED model instances directly into clean JSON layers
"""

from rest_framework import serializers
from django.contrib.auth import get_user_model
from .models import CustomUser, RoadDamage, Report, Project, ProjectMedia, AIDetection

User = get_user_model()

# ==========================================================================
# IDENTITY SERIALIZERS
# ==========================================================================

class UserSerializer(serializers.ModelSerializer):
    fullName = serializers.CharField(source='full_name', read_only=True)
    createdAt = serializers.DateTimeField(source='created_at', read_only=True)

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'fullName', 'company', 'department', 'role', 'createdAt', 'is_active'
        ]


class UserRegistrationSerializer(serializers.ModelSerializer):
    confirm_password = serializers.CharField(write_only=True)

    class Meta:
        model = User
        fields = [
            'first_name', 'last_name', 'username', 'email', 
            'password', 'confirm_password', 'company', 'department'
        ]
        extra_kwargs = {
            'password': {'write_only': True},
        }

    def validate(self, attrs):
        if attrs['password'] != attrs['confirm_password']:
            raise serializers.ValidationError({"password": "Passwords do not match."})
        return attrs

    def create(self, validated_data):
        validated_data.pop('confirm_password')
        user = User.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=validated_data['password'],
            first_name=validated_data['first_name'],
            last_name=validated_data['last_name'],
            company=validated_data.get('company', ''),
            department=validated_data.get('department', '')
        )
        return user


# ==========================================================================
# INFRASTRUCTURE ANALYSIS SERIALIZERS
# ==========================================================================

class RoadDamageSerializer(serializers.ModelSerializer):
    reportedBy = serializers.SerializerMethodField(read_only=True)
    reportedDate = serializers.DateTimeField(source='reported_date', read_only=True)

    class Meta:
        model = RoadDamage
        fields = [
            'id', 'damage_type', 'severity', 'latitude', 'longitude',
            'km_post', 'road_name', 'image_url', 'description',
            'reportedBy', 'reportedDate', 'is_repaired', 'repair_date',
            'project'
        ]

    def get_reportedBy(self, obj):
        if obj.reported_by:
            return obj.reported_by.full_name
        return "System AI Worker Node"


class ReportSerializer(serializers.ModelSerializer):
    generatedBy = serializers.CharField(source='generated_by.full_name', read_only=True)
    createdAt = serializers.DateTimeField(source='created_at', read_only=True)
    completedAt = serializers.DateTimeField(source='completed_at', read_only=True)

    class Meta:
        model = Report
        fields = [
            'id', 'title', 'format', 'status', 'file_url', 
            'file_size', 'filters', 'generatedBy', 'createdAt', 'completedAt'
        ]


# ==========================================================================
# REFACTORED PROJECT DIRECTORY MATRIX SERIALIZERS
# ==========================================================================

class AIDetectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = AIDetection
        fields = ['id', 'damage_type', 'confidence', 'model_version', 'bbox', 'detected_at']


class ProjectMediaSerializer(serializers.ModelSerializer):
    detections = AIDetectionSerializer(many=True, read_only=True)
    uploaded_by_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = ProjectMedia
        fields = [
            'id', 'project', 'file_name', 'file_path', 'annotated_path',
            'sub_folder', 'upload_batch_id', 'uploaded_by_name', 'status',
            'created_at', 'detections'
        ]
        read_only_fields = ['annotated_path', 'status', 'created_at']

    def get_uploaded_by_name(self, obj):
        # Media ingested before this field existed (or an account that's
        # since been deleted, since uploaded_by is SET_NULL) has no uploader
        # on record -- the gallery falls back to a generic label for those.
        return obj.uploaded_by.full_name if obj.uploaded_by else None


class ProjectSerializer(serializers.ModelSerializer):
    media_files = ProjectMediaSerializer(many=True, read_only=True)
    media_files_count = serializers.IntegerField(source='media_files.count', read_only=True)
    user_name = serializers.CharField(source='user.full_name', read_only=True)

    class Meta:
        model = Project
        fields = [
            'id', 'name', 'region', 'city', 'street_address', 
            'latitude', 'longitude', 'created_at', 'user_name', 
            'media_files_count', 'media_files'
        ]
        read_only_fields = ['id', 'created_at', 'user_name', 'media_files_count', 'media_files']

    def to_internal_value(self, data):
        """
        Normalizes variable keys coming from frontend forms.
        Catches 'streetAddress' variations and forces them smoothly 
        into database snake_case columns.
        """
        if hasattr(data, '_mutable') and not data._mutable:
            data = data.copy()
        elif isinstance(data, dict):
            data = data.copy()

        if 'streetAddress' in data and 'street_address' not in data:
            data['street_address'] = data['streetAddress']

        return super().to_internal_value(data)