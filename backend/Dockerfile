# syntax=docker/dockerfile:1
FROM python:3.15-slim

# libgl1/libglib2.0-0: required by opencv-python-headless at import time.
# unar: external binary rarfile falls back to for .rar archive uploads (see
# README "Notes on zip/rar upload support" -- the bundled backend/bin/UnRAR.exe
# is Windows-only; 'unrar' itself is non-free and not in Debian's default repos,
# so this uses 'unar', which rarfile.py already searches PATH for as a fallback).
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    unar \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
# ultralytics depends on torch, and plain 'pip install' on Linux resolves the
# default CUDA-enabled build -- pulling in several GB of nvidia-* wheels that
# are dead weight on a GPU-less deployment (blew the image up to 10GB+).
# Installing the CPU-only build from PyTorch's own index first satisfies that
# dependency before requirements.txt is processed, so ultralytics reuses it
# instead of pulling the CUDA one in.
#
# Split into separate RUN steps (rather than one chained command) with a pip
# cache mount on each: on a slow/flaky connection (this targets a free-tier
# VM), a mid-download failure no longer throws away everything downloaded
# before it -- the cache mount persists already-fetched wheels across retries
# even when the RUN layer itself isn't cached.
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r requirements.txt
# ultralytics itself depends on the full (GUI) opencv-python, not the headless
# build already pinned in requirements.txt above -- pip installs both since
# they're different package names even though they provide the same 'cv2'
# module, wasting a ~74MB download/install that's also more exposed to
# connection drops. Force headless back in as the final state.
RUN --mount=type=cache,target=/root/.cache/pip \
    pip uninstall -y opencv-python \
    && pip install --force-reinstall opencv-python-headless==4.13.0.92

COPY . .

# Values are placeholders -- real settings come from the .env file mounted
# at runtime via docker-compose's env_file. This is only so `collectstatic`
# (which imports settings.py) doesn't fail during the image build, since
# DATABASE_URL/JWT_SECRET_KEY have no defaults.
RUN DATABASE_URL=sqlite:///build.db JWT_SECRET_KEY=build-only \
    python manage.py collectstatic --noinput

EXPOSE 8000

CMD ["gunicorn", "dpwh_rcmed.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "1", "--threads", "2"]
