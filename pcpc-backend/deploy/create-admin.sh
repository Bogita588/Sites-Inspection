#!/usr/bin/env bash
# Creates a platform administrator. Everything is asked for here; the password is typed hidden.
# It is never printed. (Running "pnpm user:create --password ..." by hand prints the whole command line, password
# included, unless you add --silent. This script always does.)
set -euo pipefail
cd "$(dirname "$0")"

read -rp "Email address to sign in with: " EMAIL
read -rp "Full name: " NAME
read -rsp "Password (12+ characters): " PW; echo
read -rsp "Repeat the password: " PW2; echo
[ -n "$EMAIL" ] && [ -n "$NAME" ] || { echo "Email and name are required." >&2; exit 1; }
[ "$PW" = "$PW2" ] || { echo "The two passwords differ. Nothing was created." >&2; exit 1; }
[ "${#PW}" -ge 12 ] || { echo "That password is shorter than 12 characters. Nothing was created." >&2; exit 1; }

docker compose run --rm -T tools pnpm --silent user:create \
  --email "$EMAIL" --name "$NAME" --org "${ORG_NAME:-PLENG}" --org-type pleng --password "$PW" --system-role ict_admin
unset PW PW2
echo "Administrator created: $EMAIL"
