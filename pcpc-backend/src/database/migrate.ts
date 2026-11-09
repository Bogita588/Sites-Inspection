// Applies committed Drizzle migrations from drizzle/migrations.
// Run deliberately (`pnpm db:migrate`) as a controlled deployment step.
// The server never auto-migrates or auto-syncs the schema.
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { logger } from '../config/logger.js';
import { closeDatabase, db } from './index.js';

const MIGRATIONS_FOLDER = 'drizzle/migrations';

async function main(): Promise<void> {
  logger.info({ migrationsFolder: MIGRATIONS_FOLDER }, 'Applying database migrations');
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  logger.info('Database migrations applied');
}

main()
  .catch((error: unknown) => {
    logger.error({ err: error }, 'Database migration failed');
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabase();
  });
