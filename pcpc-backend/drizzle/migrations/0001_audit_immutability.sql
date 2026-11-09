-- Custom migration: make audit_logs append-only (Engineering Rule 3).
-- These triggers fire for EVERY role, including the table owner and
-- superusers, unlike GRANT/REVOKE. They are the database-level backstop.
-- Production also revokes UPDATE/DELETE/TRUNCATE from the runtime role
-- (see drizzle/sql/production-hardening.sql). Both layers are intentional.

CREATE OR REPLACE FUNCTION audit_logs_prevent_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: % is not permitted', TG_OP
    USING HINT = 'Audit entries can only be inserted. Record a new entry instead.';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_update_delete
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION audit_logs_prevent_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT
  EXECUTE FUNCTION audit_logs_prevent_mutation();
