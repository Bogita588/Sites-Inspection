import { logger } from '../../config/logger.js';
import { closeDatabase } from '../index.js';
import { withTransaction } from '../transaction.js';
import { seedReferenceData } from './seed.js';

async function main(): Promise<void> {
  await withTransaction((tx) => seedReferenceData(tx));
  logger.info('Reference data seeded');
}

main()
  .catch((error: unknown) => {
    logger.error({ err: error }, 'Seeding failed');
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
