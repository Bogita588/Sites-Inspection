import { sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import { referenceCounters } from '../../database/schema/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import type { RecordType } from '../../shared/constants/database.js';

export const referenceCountersRepository = {
  /**
   * Increments and returns the counter in ONE statement (Engineering Rule 10):
   * INSERT ... ON CONFLICT (project_id, record_type) DO UPDATE
   *   SET last_number = reference_counters.last_number + 1 RETURNING last_number.
   * Concurrent callers serialise on the row lock, so numbers are unique and
   * gap-free across committed transactions. Never MAX()+1.
   */
  async increment(projectId: string, recordType: RecordType, tx: DbExecutor = db): Promise<number> {
    const [row] = await tx
      .insert(referenceCounters)
      .values({ projectId, recordType, lastNumber: 1 })
      .onConflictDoUpdate({
        target: [referenceCounters.projectId, referenceCounters.recordType],
        set: { lastNumber: sql`${referenceCounters.lastNumber} + 1` },
      })
      .returning({ lastNumber: referenceCounters.lastNumber });
    if (!row) throw new Error('reference_counters upsert returned no row');
    return row.lastNumber;
  },
};
