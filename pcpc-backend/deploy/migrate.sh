#!/usr/bin/env bash
# Runs database migrations as the migrator login (the API's own login is not allowed to create tables).
set -euo pipefail
cd "$(dirname "$0")"
set -a; . ./.env; set +a
docker compose run --rm -e DATABASE_URL="$MIGRATOR_DATABASE_URL" tools pnpm db:migrate
