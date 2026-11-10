#!/usr/bin/env bash
# Nightly database backup: a local copy plus an off-server copy in the bucket.
# Run it by hand first, then add to cron (see DEPLOYMENT.md). It fails loudly and never keeps a bad file.
set -euo pipefail
cd "$(dirname "$0")"
set -a; . ./.env; set +a

BACKUP_DIR="${BACKUP_DIR:-$HOME/pcpc-backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
stamp="$(date +%Y-%m-%d_%H%M%S)"
file="$BACKUP_DIR/pcpc-$stamp.sql.gz"
mkdir -p "$BACKUP_DIR"
# Whatever goes wrong below, never leave a half-written file behind.
trap 'rm -f "$file.partial"' EXIT

# 1. Dump the database. "pipefail" makes a failing pg_dump fail the whole script.
docker compose exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner | gzip > "$file.partial"

# 2. Check it is really a finished dump before trusting it.
gzip -t "$file.partial"
if ! zcat "$file.partial" | tail -n 5 | grep -q "PostgreSQL database dump complete"; then
  rm -f "$file.partial"
  echo "backup FAILED: the dump did not finish" >&2
  exit 1
fi
mv "$file.partial" "$file"

# 3. Keep recent local copies only.
find "$BACKUP_DIR" -name 'pcpc-*.sql.gz' -mtime +"$KEEP_DAYS" -delete

# 4. Off-server copy (and removal of old ones there).
docker compose run --rm -T -v "$BACKUP_DIR:/backups:ro" tools node scripts/backup-upload.mjs "/backups/$(basename "$file")"

echo "backup ok: $file ($(du -h "$file" | cut -f1))"
