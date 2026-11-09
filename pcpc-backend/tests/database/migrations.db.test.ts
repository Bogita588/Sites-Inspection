import { readFileSync } from 'node:fs';
import { getTableName, is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import * as schema from '../../src/database/schema/index.js';

// The global setup has already applied every migration to an empty database.
// This test checks the result against the schema files, so it never needs editing
// when a table or migration is added.
describe('migrations', () => {
  it('create exactly the tables the schema defines', async () => {
    const expected = Object.values(schema)
      .filter((value) => is(value, PgTable))
      .map((table) => getTableName(table as PgTable))
      .sort();

    const result = await db.execute<{ table_name: string }>(sql`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `);
    const actual = result.rows.map((row) => row.table_name).sort();
    expect(actual).toEqual(expected);
  });

  it('record every migration in the journal as applied', async () => {
    const journal = JSON.parse(readFileSync('drizzle/migrations/meta/_journal.json', 'utf8')) as {
      entries: unknown[];
    };
    const applied = await db.execute(sql`SELECT 1 FROM drizzle.__drizzle_migrations`);
    expect(applied.rows).toHaveLength(journal.entries.length);
  });

  it('keep audit_logs append-only with its triggers in place', async () => {
    const triggers = await db.execute<{ tgname: string }>(sql`
      SELECT tgname FROM pg_trigger WHERE tgrelid = 'audit_logs'::regclass AND NOT tgisinternal
    `);
    expect(triggers.rows.map((row) => row.tgname).sort()).toEqual([
      'audit_logs_no_truncate',
      'audit_logs_no_update_delete',
    ]);
  });
});
