"""
Celery application for RCMED's background task queue.

Handles the two slow paths that used to block an HTTP request until they
finished: extracting frames from an uploaded video (or a video buried
inside a zip/rar archive), and running YOLO inference across a batch of
media. See api/tasks.py for the actual task definitions and
api/media_processing.py for the processing logic they wrap.
"""
import os

from celery import Celery

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'dpwh_rcmed.settings')

app = Celery('dpwh_rcmed')
app.config_from_object('django.conf:settings', namespace='CELERY')
app.autodiscover_tasks()
