#!/usr/bin/env bash
# Supabase's free tier pauses a project after 7 days with no database
# activity, and it does NOT auto-resume on the next request -- it stays
# paused until someone manually resumes it from the Supabase dashboard.
# Since this VM already runs 24/7, cron just pings the DB every few days
# (see setup-vm.sh) so a quiet week doesn't take the whole app down.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$SCRIPT_DIR/backend/.env"

if [ ! -f "$ENV_FILE" ]; then
    echo "keepalive-supabase: $ENV_FILE not found yet, skipping" >&2
    exit 0
fi

SUPABASE_URL=$(grep -E '^SUPABASE_URL=' "$ENV_FILE" | cut -d= -f2-)
SUPABASE_KEY=$(grep -E '^SUPABASE_KEY=' "$ENV_FILE" | cut -d= -f2-)

if [ -z "$SUPABASE_URL" ] || [ -z "$SUPABASE_KEY" ]; then
    echo "keepalive-supabase: SUPABASE_URL/SUPABASE_KEY not set in $ENV_FILE, skipping" >&2
    exit 0
fi

# Any real query against PostgREST counts as DB activity. Hitting a real
# table (not just the API root) is what actually touches the database --
# 'users' (api.CustomUser, see backend/api/models.py) always exists and this
# only ever reads at most 1 row.
curl -fsS -o /dev/null \
    -H "apikey: $SUPABASE_KEY" \
    -H "Authorization: Bearer $SUPABASE_KEY" \
    "$SUPABASE_URL/rest/v1/users?select=id&limit=1"
