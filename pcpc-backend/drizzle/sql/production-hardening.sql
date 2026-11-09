-- =====================================================================
-- PCPC PRODUCTION HARDENING. NOT A MIGRATION. NEVER AUTO-APPLIED.
-- A DBA runs this once, manually, as a superuser, on a fresh database
-- BEFORE the first `pnpm db:migrate`. Replace every <<PLACEHOLDER>>;
-- never commit real passwords.
--
-- pcpc_migrator: owns the schema and runs migrations (deploy step only).
-- pcpc_app:      runtime login used by the API. Owns nothing, so it
--                cannot drop or disable the audit triggers.
-- =====================================================================

CREATE ROLE pcpc_migrator LOGIN PASSWORD '<<MIGRATOR_PASSWORD>>';
CREATE ROLE pcpc_app      LOGIN PASSWORD '<<APP_PASSWORD>>';

ALTER DATABASE <<DATABASE_NAME>> OWNER TO pcpc_migrator;
ALTER SCHEMA public OWNER TO pcpc_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON DATABASE <<DATABASE_NAME>> FROM PUBLIC;

GRANT CONNECT ON DATABASE <<DATABASE_NAME>> TO pcpc_app;
GRANT USAGE ON SCHEMA public TO pcpc_app;

-- Tables created later by pcpc_migrator (via migrations) automatically
-- grant the runtime role read/insert/update. No DELETE by default:
-- business records are never hard-deleted (Rule 3).
ALTER DEFAULT PRIVILEGES FOR ROLE pcpc_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE ON TABLES TO pcpc_app;

-- ---- Run the block below AFTER `pnpm db:migrate` as pcpc_migrator ----
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO pcpc_app;

-- Expired idempotency keys are operational data and may be purged.
GRANT DELETE ON idempotency_keys TO pcpc_app;

-- audit_logs: insert and read only. Second layer behind the triggers.
REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM pcpc_app;
