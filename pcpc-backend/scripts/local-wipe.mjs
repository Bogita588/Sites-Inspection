/* global process, console, URL */
// Empties a LOCAL development database so you can start from a clean slate.
// Keeps the reference data (disciplines, roles, permissions, role_permissions). Removes everything else, including users.
// It refuses to run against anything but localhost. Usage:  node --env-file=.env scripts/local-wipe.mjs --yes
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Run it as: node --env-file=.env scripts/local-wipe.mjs --yes');
  process.exit(2);
}
const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
  console.error(`Refusing to wipe "${host}". This script only runs against localhost.`);
  process.exit(2);
}
if (!process.argv.includes('--yes')) {
  console.error(`This would delete ALL data in ${host} except the reference data. Add --yes to go ahead.`);
  process.exit(2);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query('BEGIN');
  await client.query('ALTER TABLE audit_logs DISABLE TRIGGER USER');
  await client.query(`
    DO $$
    DECLARE names text;
    BEGIN
      SELECT string_agg(format('%I.%I', schemaname, tablename), ', ') INTO names
      FROM pg_tables
      WHERE schemaname = 'public' AND tablename NOT IN ('disciplines', 'roles', 'permissions', 'role_permissions');
      EXECUTE 'TRUNCATE TABLE ' || names || ' RESTART IDENTITY CASCADE';
    END $$;`);
  await client.query('ALTER SEQUENCE project_reference_seq RESTART WITH 1');
  await client.query('ALTER TABLE audit_logs ENABLE TRIGGER USER');
  await client.query('COMMIT');
  console.log(`Wiped ${host}. Reference data kept. Next: create the administrator.`);
} catch (error) {
  await client.query('ROLLBACK');
  console.error('Nothing was deleted:', error.message);
  process.exit(1);
} finally {
  await client.end();
}
