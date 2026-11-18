import { parseArgs } from 'node:util';
import { logger } from '../../config/logger.js';
import { PROCESSABLE_IMAGE_TYPES } from '../../features/attachments/attachments.constants.js';
import { processAttachmentImage } from '../../features/attachments/attachments.images.js';
import { listUnprocessedImages } from '../../features/attachments/attachments.repository.js';
import { closeDatabase } from '../index.js';

// Makes the smaller sizes of photos uploaded before they existed. Safe to run again: it only touches photos that still lack them, and a
// photo that cannot be read is skipped (and counted), never fatal.
// Usage: pnpm images:backfill [--limit 500]
async function main(): Promise<void> {
  const { values } = parseArgs({ options: { limit: { type: 'string', default: '100000' } } });
  const limit = Number(values.limit);
  if (!Number.isInteger(limit) || limit < 1) throw new Error('--limit must be a whole number above zero');

  let done = 0;
  let skipped = 0;
  let after: string | null = null;
  while (done + skipped < limit) {
    const batch = await listUnprocessedImages(after, Math.min(20, limit - done - skipped), PROCESSABLE_IMAGE_TYPES);
    if (batch.length === 0) break;
    const results = await Promise.all(batch.map((row) => processAttachmentImage(row)));
    results.forEach((row) => (row.processedAt ? (done += 1) : (skipped += 1)));
    after = batch[batch.length - 1]!.id;
    logger.info({ done, skipped }, 'Photos processed so far');
  }
  logger.info({ done, skipped }, 'Image backfill finished');
}

main()
  .catch((error: unknown) => {
    logger.error({ err: error }, 'Image backfill failed');
    process.exitCode = 1;
  })
  .finally(() => void closeDatabase());
