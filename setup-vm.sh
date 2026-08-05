#!/usr/bin/env bash
# One-time bootstrap for a fresh e2-micro VM. Run over SSH as described in
# DEPLOYMENT.md. Safe to re-run (each step checks whether it's already done).
set -euo pipefail

REPO_DIR="$HOME/RCMED-WebApp"
# The repo is private, so plain https clone/pull needs a token. Pass one via
# GITHUB_TOKEN=ghp_xxx bash setup-vm.sh (a fine-grained PAT scoped to just
# this repo, Contents: Read-only, is enough). Falls back to a plain URL
# (works only if the repo is ever made public).
if [ -n "${GITHUB_TOKEN:-}" ]; then
    REPO_URL="https://${GITHUB_TOKEN}@github.com/ChadMaddela/RCMED-WebApp.git"
else
    REPO_URL="https://github.com/ChadMaddela/RCMED-WebApp.git"
fi
SWAPFILE="/swapfile"
SWAP_SIZE_MB=2048

echo "== Installing Docker =="
if ! command -v docker >/dev/null 2>&1; then
    curl -fsSL https://get.docker.com | sudo sh
    sudo usermod -aG docker "$USER"
    echo "Docker installed. You may need to log out and back in for group membership to take effect."
else
    echo "Docker already installed, skipping."
fi

echo "== Configuring ${SWAP_SIZE_MB}MB swapfile =="
# e2-micro has 1GB RAM; a swapfile is the cheap insurance against the
# backend/worker/redis containers plus YOLO inference OOM-killing each other
# under load, at the cost of falling back to (slow) disk when it's used.
if [ ! -f "$SWAPFILE" ]; then
    sudo fallocate -l "${SWAP_SIZE_MB}M" "$SWAPFILE"
    sudo chmod 600 "$SWAPFILE"
    sudo mkswap "$SWAPFILE"
    sudo swapon "$SWAPFILE"
    echo "$SWAPFILE none swap sw 0 0" | sudo tee -a /etc/fstab
else
    echo "Swapfile already exists, skipping."
fi

echo "== Cloning repo =="
if [ ! -d "$REPO_DIR" ]; then
    git clone "$REPO_URL" "$REPO_DIR"
else
    echo "Repo already cloned at $REPO_DIR, skipping (run 'git pull' there to update)."
fi
chmod +x "$REPO_DIR/keepalive-supabase.sh"

echo "== Scheduling Supabase keep-alive cron (Mon & Thu, 03:00) =="
# Supabase's free tier pauses a project after 7 days of inactivity and needs
# a manual resume in the dashboard afterward -- twice a week is well under
# that window. No-op until backend/.env exists (see keepalive-supabase.sh).
CRON_LINE="0 3 * * 1,4 $REPO_DIR/keepalive-supabase.sh >> $REPO_DIR/keepalive.log 2>&1"
( crontab -l 2>/dev/null | grep -vF "$REPO_DIR/keepalive-supabase.sh" ; echo "$CRON_LINE" ) | crontab -

cat <<EOF

Bootstrap done. Next steps (see DEPLOYMENT.md):
  1. Create $REPO_DIR/.env             (CADDY_HOSTNAME, REACT_APP_SUPABASE_*)
  2. Create $REPO_DIR/backend/.env     (Django/Supabase/JWT/email secrets)
  3. cd $REPO_DIR && docker compose up -d --build
EOF
