#!/usr/bin/env bash
# Sets up the showcase: a demo project, one account per role, and a small realistic story.
# Passwords for the demo accounts are generated and shown once at the end.
set -euo pipefail
cd "$(dirname "$0")"

read -rp "Administrator email: " ADMIN_EMAIL
read -rsp "Administrator password: " ADMIN_PASSWORD; echo
read -rp "Your own email (demo accounts are made from it, for example you+pm@gmail.com): " BASE_EMAIL
read -rp "Also add a sample document and photo? Needs file storage working (y/N): " FILES

args=()
[ "${FILES,,}" = "y" ] && args+=(--with-files)
export ADMIN_EMAIL ADMIN_PASSWORD BASE_EMAIL
# Passed by name only, so nothing secret appears in the command line.
docker compose run --rm -T -e ADMIN_EMAIL -e ADMIN_PASSWORD -e BASE_EMAIL -e SHOWCASE_REFERENCE -e SHOWCASE_TAG -e APP_URL tools node scripts/showcase-setup.mjs "${args[@]}"
unset ADMIN_PASSWORD
