# Deploying RCMED to Google Cloud (free tier)

Everything — Django, the Celery worker, Redis, and the React frontend — runs in four containers on a single free `e2-micro` Compute Engine VM, reverse-proxied by Caddy which also provides free HTTPS via a [sslip.io](https://sslip.io) hostname (no domain needed).

**Known limitations:**
- `e2-micro` has a shared, burstable vCPU and 1GB RAM. AI inference (YOLO on CPU) will be noticeably slower than on your local machine, and a 2GB swapfile is configured as insurance against OOM under load rather than a real fix — this was a deliberate cost/performance tradeoff to keep the whole deployment at $0/month. Upgrading later to `e2-small`/`e2-medium` is a one-line change (see [Scaling up later](#scaling-up-later)).
- Supabase's free tier **pauses the project after 7 days with no database activity**, and does not auto-resume — it stays paused until someone clicks "Resume" in the Supabase dashboard. `setup-vm.sh` installs a cron job (`keepalive-supabase.sh`, Mon & Thu at 03:00) that pings the database just to prevent this; if you ever move the DB off Supabase or change its URL, update or remove that cron entry.

## 0. Prerequisites

- A Google account with a GCP project. If you don't have `gcloud` installed: https://cloud.google.com/sdk/docs/install
- A billing account linked to the project. Free-tier resources need billing enabled on the project even though they cost $0 — GCP won't provision Compute Engine without it. (Google will not auto-charge you for staying within free-tier limits; go over and you're billed normally.)
- Your GitHub repo URL (`https://github.com/ChadMaddela/RCMED-WebApp`). This repo is **private**, so unauthenticated requests from the VM (raw file fetches, `git clone`) get a 404, not a permission error — GitHub returns 404 rather than 403 for private repos to avoid confirming they exist. Generate a fine-grained [personal access token](https://github.com/settings/personal-access-tokens/new) scoped to just this repo with **Contents: Read-only** before step 2.

```powershell
gcloud auth login
gcloud projects create rcmed-hosting --name="RCMED"
gcloud config set project rcmed-hosting
# Link billing via the console if you haven't already:
# https://console.cloud.google.com/billing/linkedaccount?project=rcmed-hosting
gcloud services enable compute.googleapis.com
```

## 1. Reserve a static IP and create the VM

Free-tier `e2-micro` is only free in `us-west1`, `us-central1`, and `us-east1`. This uses `us-central1-a`.

```powershell
gcloud compute addresses create rcmed-ip --region=us-central1

gcloud compute firewall-rules create rcmed-allow-web `
  --network=default --direction=INGRESS --action=ALLOW `
  --rules=tcp:80,tcp:443 --target-tags=rcmed-web

gcloud compute instances create rcmed-vm `
  --zone=us-central1-a `
  --machine-type=e2-micro `
  --image-family=debian-12 --image-project=debian-cloud `
  --boot-disk-size=30GB --boot-disk-type=pd-standard `
  --address=rcmed-ip `
  --tags=rcmed-web
```

Get the static IP and derive the sslip.io hostname (replace dots with dashes):

```powershell
gcloud compute instances describe rcmed-vm --zone=us-central1-a `
  --format="get(networkInterfaces[0].accessConfigs[0].natIP)"
# e.g. 34.123.45.67  ->  hostname is 34-123-45-67.sslip.io
```

## 2. Bootstrap the VM

Since the repo is private, `curl`-ing the raw script won't work unauthenticated — copy it up directly instead, from your local machine:

```powershell
gcloud compute scp setup-vm.sh rcmed-vm:~/setup-vm.sh --zone=us-central1-a
gcloud compute ssh rcmed-vm --zone=us-central1-a
```

Then, on the VM, with the token you generated in step 0:

```bash
GITHUB_TOKEN=ghp_your_token_here bash setup-vm.sh
```

This installs Docker, sets up a 2GB swapfile, and clones the repo to `~/RCMED-WebApp`. Log out and back in once (`exit`, then `gcloud compute ssh rcmed-vm --zone=us-central1-a` again) so your SSH session picks up Docker group permissions.

## 3. Write the two `.env` files

`cd ~/RCMED-WebApp`, then create `.env` (repo root — used by `docker-compose.yml` for build args and the Caddy hostname):

```bash
cat > .env <<'EOF'
CADDY_HOSTNAME=34-123-45-67.sslip.io
REACT_APP_SUPABASE_URL=https://your-project.supabase.co
REACT_APP_SUPABASE_ANON_KEY=your-anon-key
EOF
```

And `backend/.env` (same variables as `backend/.env.example`, filled in for production):

```bash
cat > backend/.env <<'EOF'
SECRET_KEY=<generate a long random string>
DEBUG=False
ALLOWED_HOSTS=34-123-45-67.sslip.io

DATABASE_URL=postgresql://user:password@host:6543/postgres?sslmode=require
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_KEY=your-supabase-service-role-key

CORS_ALLOWED_ORIGINS=https://34-123-45-67.sslip.io
FRONTEND_URL=https://34-123-45-67.sslip.io

JWT_SECRET_KEY=<generate a different long random string>

EMAIL_HOST_USER=your-email@example.com
EMAIL_HOST_PASSWORD=your-app-password
EOF
```

`REDIS_URL` isn't needed here — `docker-compose.yml` sets it to `redis://redis:6379/0` for both `backend` and `worker` automatically.

Generate random secrets with `python3 -c "import secrets; print(secrets.token_urlsafe(50))"` if Python's on the VM, or any password generator.

## 4. Build and start

```bash
docker compose up -d --build
```

First build downloads/installs `torch`/`ultralytics`/`opencv` — expect this to take a while on `e2-micro`'s modest CPU. Once it's done:

```bash
docker compose ps            # all 4 services should be "running"/"healthy"
docker compose logs worker   # confirm Celery connected to redis, no errors
```

## 5. Verify

- Visit `https://34-123-45-67.sslip.io/` — should load the React app with a valid HTTPS cert (Caddy provisions it automatically on first request; give it a few seconds).
- Log in, upload a test photo, run AI detection, confirm a result appears. Watch `docker compose logs -f worker` during this — it's the step most likely to surface the RAM/CPU constraints in practice.
- Check `https://34-123-45-67.sslip.io/admin/` loads styled correctly (confirms whitenoise/static files are working).

## Updating after a code change

```bash
cd ~/RCMED-WebApp && git pull && docker compose up -d --build
```

## Scaling up later

If the demo needs to move toward production, or CPU inference proves too slow:

- **Bigger VM**: `gcloud compute instances stop rcmed-vm --zone=us-central1-a`, then `gcloud compute instances set-machine-type rcmed-vm --zone=us-central1-a --machine-type=e2-medium`, then start it again — no other changes needed, same containers, same `.env` files.
- **GPU inference**: would mean moving the worker off this VM to a GPU-capable service (e.g. Cloud Run with an attached L4 GPU) — a bigger architectural change, not a config tweak, since GPUs aren't available on Compute Engine's free tier or on `e2` machine types at all.
- **Custom domain**: point an A record at the static IP (`gcloud compute addresses describe rcmed-ip --region=us-central1`), then change `CADDY_HOSTNAME` in `.env` and `ALLOWED_HOSTS`/`CORS_ALLOWED_ORIGINS`/`FRONTEND_URL` in `backend/.env` to the real domain, and `docker compose up -d --build`. Caddy will get a new cert automatically.
