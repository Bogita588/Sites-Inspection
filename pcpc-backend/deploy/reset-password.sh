#!/usr/bin/env bash
# Issues a one-time password-reset link for someone who already has an account but cannot sign in.
# Prints the link once; it is never stored anywhere readable. Pass it on yourself (chat, phone, in person) --
# there is no "forgot password" self-service page or account-email delivery for this yet.
#   ./reset-password.sh someone@pleng.net
set -euo pipefail
cd "$(dirname "$0")"

EMAIL="${1:-}"
[ -n "$EMAIL" ] || { echo "Usage: ./reset-password.sh <email>" >&2; exit 2; }

set -a; . ./.env; set +a
WEB_ADDRESS="${APP_BASE_URL:-$(echo "${APP_ORIGINS:-}" | cut -d',' -f1)}"

OUTPUT="$(docker compose run --rm -T tools pnpm --silent user:reset-password --email "$EMAIL")"
TOKEN="$(printf '%s\n' "$OUTPUT" | sed -n 's/^TOKEN=//p')"
EXPIRES="$(printf '%s\n' "$OUTPUT" | sed -n 's/^EXPIRES_AT=//p')"
[ -n "$TOKEN" ] || { echo "$OUTPUT" >&2; exit 1; }

echo "One-time link (works once, expires $EXPIRES):"
echo "${WEB_ADDRESS}/reset-password?token=${TOKEN}"
