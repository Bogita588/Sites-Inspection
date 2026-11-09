// Applies committed Drizzle migrations from drizzle/migrations.
// Run deliberately (`pnpm db:migrate`) as a controlled deployment step.
// The server never auto-migrates or auto-syncs the schema.
import { pathToFileURL } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

export const MIGRATIONS_FOLDER = 'drizzle/migrations';

/**
 * Applies all pending migrations to `databaseUrl` using a short-lived
 * connection. It does not depend on the app's env or pool, so the test
 * harness can run it against a container.
 */
export async function runMigrations(databaseUrl: string): Promise<void> {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await pool.end();
  }
}

async function main(): Promise<void> {
  const { env } = await import('../config/env.js');
  const { logger } = await import('../config/logger.js');
  try {
    logger.info({ migrationsFolder: MIGRATIONS_FOLDER }, 'Applying database migrations');
    await runMigrations(env.DATABASE_URL);
    logger.info('Database migrations applied');
  } catch (error) {
    logger.error({ err: error }, 'Database migration failed');
    process.exitCode = 1;
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  await main();
}
