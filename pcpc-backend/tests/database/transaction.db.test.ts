import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs, referenceCounters } from '../../src/database/schema/index.js';
import { withTransaction } from '../../src/database/transaction.js';
import { recordAudit } from '../../src/features/audit-logs/index.js';
import { nextReference } from '../../src/features/reference-counters/index.js';
import { newId } from '../../src/shared/utils/uuid.js';
import { insertProject, resetDatabase } from '../setup/db.js';

beforeEach(async () => {
  await resetDatabase();
});

describe('withTransaction', () => {
  it('rolls back writes from two repositories sharing one tx and rethrows the original error', async () => {
    const projectId = await insertProject();
    const entityId = newId();
    const failure = new Error('fail after both writes');

    await expect(
      withTransaction(async (tx) => {
        // Write 1: reference-counters repository (via its public service).
        await nextReference(tx, projectId, 'instruction');
        // Write 2: audit-logs repository (via its public service).
        await recordAudit(tx, {
          actorUserId: null,
          action: 'instruction.created',
          entityType: 'instruction',
          entityId,
          projectId,
        });
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(
      await db.select().from(referenceCounters).where(eq(referenceCounters.projectId, projectId)),
    ).toHaveLength(0);
    expect(await db.select().from(auditLogs).where(eq(auditLogs.entityId, entityId))).toHaveLength(
      0,
    );
  });

  it('commits writes from both repositories and returns the callback result', async () => {
    const projectId = await insertProject();
    const result = await withTransaction(async (tx) => {
      const ref = await nextReference(tx, projectId, 'instruction');
      await recordAudit(tx, {
        actorUserId: null,
        action: 'instruction.created',
        entityType: 'instruction',
        entityId: newId(),
        projectId,
      });
      return ref;
    });
    expect(result).toBe('INS-0001');
    expect(
      await db.select().from(auditLogs).where(eq(auditLogs.projectId, projectId)),
    ).toHaveLength(1);
  });
});
