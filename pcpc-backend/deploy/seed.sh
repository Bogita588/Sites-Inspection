#!/usr/bin/env bash
# Loads the reference data (roles, permissions, disciplines) as the MIGRATOR login.
#
# Why not the API's own login: when a release REMOVES a permission from a role, the seed has to delete that link, and the API's
# login is deliberately not allowed to delete anything. The migrator owns the tables and may. Running it as the migrator is
# always safe: when nothing is being removed it only adds and updates, exactly as before.
set -euo pipefail
cd "$(dirname "$0")"
set -a; . ./.env; set +a
docker compose run --rm -e DATABASE_URL="$MIGRATOR_DATABASE_URL" tools pnpm db:seed
