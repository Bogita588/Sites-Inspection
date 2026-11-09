import pg from 'pg';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../../src/database/migrate.js';

const EXPECTED_TABLES = [
  'audit_logs',
  'disciplines',
  'idempotency_keys',
  'organisations',
  'permissions',
  'project_members',
  'project_organisations',
  'projects',
  'reference_counters',
  'refresh_tokens',
  'role_permissions',
  'roles',
  'user_system_roles',
  'users',
];

const FRESH_DB = 'migrations_fresh_check';
const baseUrl = inject('databaseUrl');

async function adminQuery(text: string): Promise<void> {
  const client = new pg.Client({ connectionString: baseUrl });
  await client.connect();
  try {
    await client.query(text);
  } finally {
    await client.end();
  }
}

describe('migrations', () => {
  afterAll(async () => {
    await adminQuery(`DROP DATABASE IF EXISTS ${FRESH_DB}`);
  });

  it('apply cleanly to an empty database and create all tables and audit triggers', async () => {
    await adminQuery(`DROP DATABASE IF EXISTS ${FRESH_DB}`);
    await adminQuery(`CREATE DATABASE ${FRESH_DB}`);
    const freshUrl = new URL(baseUrl);
    freshUrl.pathname = `/${FRESH_DB}`;

    await expect(runMigrations(freshUrl.toString())).resolves.toBeUndefined();

    const client = new pg.Client({ connectionString: freshUrl.toString() });
    await client.connect();
    try {
      const tables = await client.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables
          WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
      );
      expect(tables.rows.map((row) => row.table_name)).toEqual(EXPECTED_TABLES);

      const triggers = await client.query<{ tgname: string }>(
        `SELECT tgname FROM pg_trigger
          WHERE tgrelid = 'audit_logs'::regclass AND NOT tgisinternal ORDER BY tgname`,
      );
      expect(triggers.rows.map((row) => row.tgname)).toEqual([
        'audit_logs_no_truncate',
        'audit_logs_no_update_delete',
      ]);

      const applied = await client.query('SELECT 1 FROM drizzle.__drizzle_migrations');
      expect(applied.rowCount).toBe(3);
    } finally {
      await client.end();
    }
  });
});
