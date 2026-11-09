// setupFile for the `database` project. It runs before each test file is
// imported, so src/config/env.ts and the pool see the container URL.
import { afterAll, inject } from 'vitest';

process.env['DATABASE_URL'] = inject('databaseUrl');

afterAll(async () => {
  // Imported lazily so the pool is created only after DATABASE_URL is set.
  const { closeDatabase } = await import('../../src/database/index.js');
  await closeDatabase();
});
