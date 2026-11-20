# backend/dpwh_rcmed/settings.py

import os
from datetime import timedelta
from decouple import config
import dj_database_url

# ==========================================================================
# CORE SECURITY CONFIGURATIONS
# ==========================================================================
SECRET_KEY = config('SECRET_KEY', default='django-insecure-fallback-key')
DEBUG = config('DEBUG', default=False, cast=bool)
ALLOWED_HOSTS = config('ALLOWED_HOSTS', default='').split(',')

ROOT_URLCONF = 'dpwh_rcmed.urls'
WSGI_APPLICATION = 'dpwh_rcmed.wsgi.application'

# ==========================================================================
# DATABASE SUITE CONFIGURATIONS (SUPABASE INTEGRATION)
# ==========================================================================
db_config = dj_database_url.config(
    default=config('DATABASE_URL'),
    conn_max_age=600
)

# Enforce clean target search routing mappings to intercept existing public tables
if db_config.get('ENGINE') == 'django.db.backends.postgresql':
    db_config['OPTIONS'] = {
        'options': '-c search_path=public'
    }

DATABASES = {
    'default': db_config
}

# ==========================================================================
# SUPABASE STORAGE CONFIGURATIONS
# ==========================================================================
SUPABASE_URL = config('SUPABASE_URL', default='')
SUPABASE_KEY = config('SUPABASE_KEY', default='')

# ==========================================================================
# CORE PLUGINS & APPLICATION REGISTRY
# ==========================================================================
AUTH_USER_MODEL = 'api.CustomUser'

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'django_extensions',
    
    # Third party dependencies
    'rest_framework',
    'rest_framework_simplejwt',
    # Required for RefreshToken.blacklist() in logout_user -- without it the
    # method doesn't exist, every logout 400s, and refresh tokens stay valid
    # for their full lifetime after the user logs out.
    'rest_framework_simplejwt.token_blacklist',
    'corsheaders',
    
    # Local core applications
    'api',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

# ==========================================================================
# DJANGO REST FRAMEWORK & SIMPLEJWT BEARER POLICIES
# ==========================================================================
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework_simplejwt.authentication.JWTAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
}

SIMPLE_JWT = {
    'SIGNING_KEY': config('JWT_SECRET_KEY'),
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=15),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=7),
    'ROTATE_REFRESH_TOKENS': False,
    'BLACKLIST_AFTER_ROTATION': True,
    'UPDATE_LAST_LOGIN': False,
}

# ==========================================================================
# CROSS-ORIGIN RESOURCE SHARING (CORS) RULES
# ==========================================================================
CORS_ALLOW_CREDENTIALS = True
CORS_ALLOWED_ORIGINS = config('CORS_ALLOWED_ORIGINS', default='').split(',')

# ==========================================================================
# IDENTITY CREDENTIAL VALIDATORS
# ==========================================================================
AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
        'OPTIONS': {'min_length': 8}
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]

# ==========================================================================
# GRAPHICAL UI LAYER TEMPLATE PROCESSORS
# ==========================================================================
TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

# ==========================================================================
# ASSET STORAGE LOCATIONS
# ==========================================================================
# 'django-static/', not 'static/': the deployed frontend's own CRA build
# output (JS/CSS bundles) also lives under /static/ by convention, and Caddy
# routes by URL prefix -- sharing the prefix with Django's admin/whitenoise
# static files means one of the two 404s no matter how Caddy's rules are
# ordered. See frontend/Caddyfile's matching /django-static/* route.
STATIC_URL = 'django-static/'
STATIC_ROOT = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'staticfiles')
STORAGES = {
    'staticfiles': {
        'BACKEND': 'whitenoise.storage.CompressedManifestStaticFilesStorage',
    },
}
MEDIA_URL = 'media/'
MEDIA_ROOT = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'media')

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# Pinned explicitly: this was never set, so it ran on Django 4.2's default of
# False. Django 5.0 flipped the default to True, which would silently change
# how every timestamp is stored and serialized. Moving to True (with
# TIME_ZONE = 'Asia/Manila') is worth doing, but as its own tested change.
USE_TZ = False

# Deployed behind Caddy's reverse proxy, which terminates TLS and forwards
# the original scheme via this header -- without it Django thinks every
# request is plain HTTP, breaking CSRF/cookie "secure" checks.
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')

# ==========================================================================
# AUTOMATED SMTP MAIL OUTBOUND PIPELINES
# ==========================================================================
EMAIL_BACKEND = 'django.core.mail.backends.smtp.EmailBackend'
EMAIL_HOST = 'smtp.gmail.com'
EMAIL_PORT = 587
EMAIL_USE_TLS = True

EMAIL_HOST_USER = config('EMAIL_HOST_USER', default='charlesdarwin_maddela@tup.edu.ph')
EMAIL_HOST_PASSWORD = config('EMAIL_HOST_PASSWORD', default='')
DEFAULT_FROM_EMAIL = f"Project RCMED Team <{EMAIL_HOST_USER}>"

# React Client Application Router context
FRONTEND_URL = config('FRONTEND_URL', default='http://localhost:3000')

# ==========================================================================
# CELERY / REDIS BACKGROUND TASK QUEUE
# ==========================================================================
# Redis doubles as both the task broker and the result backend -- simplest
# setup for a single-service queue like this, no separate result store
# needed. Locally this points at the rcmed-redis Docker container (see
# README); in production point REDIS_URL at a managed Redis instance.
REDIS_URL = config('REDIS_URL', default='redis://localhost:6379/0')
CELERY_BROKER_URL = REDIS_URL
CELERY_RESULT_BACKEND = REDIS_URL
CELERY_ACCEPT_CONTENT = ['json']
CELERY_TASK_SERIALIZER = 'json'
CELERY_RESULT_SERIALIZER = 'json'
CELERY_TASK_TRACK_STARTED = True
CELERY_RESULT_EXPIRES = 3600  # 1hr is plenty of time for the frontend to finish polling a task
