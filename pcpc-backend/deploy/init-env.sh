#!/usr/bin/env bash
# Creates deploy/.env from .env.example with every password and secret generated for you.
# Run once. It will not overwrite an existing .env.
set -euo pipefail
cd "$(dirname "$0")"

if [ -e .env ]; then
  echo ".env already exists. Not touching it. (Delete it first only if you are sure.)" >&2
  exit 1
fi

pg="$(openssl rand -hex 24)"          # letters and digits only, so they are safe inside DATABASE_URL
mig="$(openssl rand -hex 24)"
app="$(openssl rand -hex 24)"
jwt="$(openssl rand -base64 48 | tr -d '\n')"

cp .env.example .env
chmod 600 .env
db="$(grep -E '^POSTGRES_DB=' .env | cut -d= -f2)"

sed -i \
  -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$pg|" \
  -e "s|^MIGRATOR_DB_PASSWORD=.*|MIGRATOR_DB_PASSWORD=$mig|" \
  -e "s|^APP_DB_PASSWORD=.*|APP_DB_PASSWORD=$app|" \
  -e "s|^DATABASE_URL=.*|DATABASE_URL=postgres://pcpc_app:$app@db:5432/$db|" \
  -e "s|^MIGRATOR_DATABASE_URL=.*|MIGRATOR_DATABASE_URL=postgres://pcpc_migrator:$mig@db:5432/$db|" \
  -e "s|^JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=$jwt|" \
  .env

echo "Created deploy/.env with generated passwords and secrets (not shown)."
echo
echo "Still for you to fill in with:  nano .env"
grep -n "CHANGE_ME" .env | sed 's/=.*/=  <- fill in/' || true
