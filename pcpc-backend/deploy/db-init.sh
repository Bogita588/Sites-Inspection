#!/usr/bin/env bash
# Applies drizzle/sql/production-hardening.sql with your generated passwords, in the two steps it describes.
#   ./db-init.sh before    once, on a fresh database, BEFORE the first migration
#   ./db-init.sh after     after every migration (safe to repeat); also checks the result
set -euo pipefail
cd "$(dirname "$0")"
set -a; . ./.env; set +a

SQL="../drizzle/sql/production-hardening.sql"
MARK='Run the block below AFTER'
[ -f "$SQL" ] || { echo "Cannot find $SQL" >&2; exit 1; }
grep -q "$MARK" "$SQL" || { echo "The hardening file no longer has its '$MARK' line; stopping so nothing is half-applied." >&2; exit 1; }

psql_admin() { docker compose exec -T -e PGPASSWORD="$POSTGRES_PASSWORD" db psql -h localhost -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -q "$@"; }
psql_migrator() { docker compose exec -T -e PGPASSWORD="$MIGRATOR_DB_PASSWORD" db psql -h localhost -U pcpc_migrator -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -q "$@"; }

case "${1:-}" in
  before)
    exists="$(psql_admin -tA -c "select count(*) from pg_roles where rolname in ('pcpc_migrator','pcpc_app')")"
    if [ "$exists" != "0" ]; then
      echo "The database logins already exist, so this step was already done. Not repeating it." >&2
      exit 1
    fi
    # Everything BEFORE the marker, with the placeholders filled in. Passwords never touch disk.
    sed "/$MARK/,\$d" "$SQL" \
      | sed -e "s|<<MIGRATOR_PASSWORD>>|$MIGRATOR_DB_PASSWORD|g" -e "s|<<APP_PASSWORD>>|$APP_DB_PASSWORD|g" -e "s|<<DATABASE_NAME>>|$POSTGRES_DB|g" \
      | psql_admin
    echo "done: the migrator and app logins exist and the database is locked down."
    ;;
  after)
    sed -n "/$MARK/,\$p" "$SQL" | psql_migrator
    echo "done: grants applied. Checking:"
    bad=0
    check() { # description, sql returning t or f, wanted
      got="$(psql_admin -tA -c "$2")"
      if [ "$got" = "$3" ]; then echo "  ok    $1"; else echo "  WRONG $1 (got $got, wanted $3)"; bad=1; fi
    }
    check "the API login can read and write ordinary records" "select has_table_privilege('pcpc_app','users','SELECT') and has_table_privilege('pcpc_app','users','INSERT') and has_table_privilege('pcpc_app','users','UPDATE')" t
    check "the API login can add audit entries"               "select has_table_privilege('pcpc_app','audit_logs','INSERT')" t
    check "the API login can NOT delete audit entries"        "select has_table_privilege('pcpc_app','audit_logs','DELETE')" f
    check "the API login can NOT delete ordinary records"     "select has_table_privilege('pcpc_app','users','DELETE')" f
    check "the API login does not own the audit table"        "select pg_get_userbyid(relowner) <> 'pcpc_app' from pg_class where relname='audit_logs'" t
    [ "$bad" = "0" ] || { echo "The hardening did not come out as intended. Do not go live; tell me the lines marked WRONG." >&2; exit 1; }
    ;;
  *)
    echo "Usage: ./db-init.sh before | after" >&2
    exit 2
    ;;
esac
