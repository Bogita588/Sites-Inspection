import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs, projects } from '../../src/database/schema/index.js';
import { withTransaction } from '../../src/database/transaction.js';
import {
  listAuditEntries,
  recordAudit,
  type AuditEntryInput,
} from '../../src/features/audit-logs/index.js';
import { newId } from '../../src/shared/utils/uuid.js';
import { insertProject, insertUser, resetDatabase } from '../setup/db.js';

const APPEND_ONLY = /audit_logs is append-only/;

function entry(overrides: Partial<AuditEntryInput> = {}): AuditEntryInput {
  return {
    actorUserId: null,
    action: 'test.action',
    entityType: 'test_entity',
    entityId: newId(),
    ...overrides,
  };
}

async function insertOneAuditRow(): Promise<string> {
  const row = await withTransaction((tx) => recordAudit(tx, entry()));
  return row.id;
}

/**
 * The PostgreSQL error is the `cause` of Drizzle's wrapper error. Match on
 * the whole chain so the assertion checks the trigger's message.
 */
function errorChainText(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  while (current instanceof Error) {
    parts.push(current.message);
    current = current.cause;
  }
  return parts.join(' | ');
}

async function expectAppendOnly(run: () => Promise<unknown>): Promise<void> {
  let caught: unknown;
  try {
    await run();
  } catch (error) {
    caught = error;
  }
  expect(caught, 'statement should have been rejected').toBeInstanceOf(Error);
  expect(errorChainText(caught)).toMatch(APPEND_ONLY);
}

// Type-level checks, enforced by `pnpm typecheck` (never executed).
function typeLevelChecks(): void {
  // @ts-expect-error tx is required: an entry cannot be written without a transaction.
  void recordAudit(entry());
  // @ts-expect-error the root db is not a transaction.
  void recordAudit(db, entry());
}

beforeEach(async () => {
  await resetDatabase();
});

describe('audit_logs immutability (trigger)', () => {
  it('allows INSERT', async () => {
    const id = await insertOneAuditRow();
    const rows = await db.select().from(auditLogs).where(eq(auditLogs.id, id));
    expect(rows).toHaveLength(1);
  });

  it('rejects UPDATE', async () => {
    const id = await insertOneAuditRow();
    await expectAppendOnly(() =>
      db.update(auditLogs).set({ reason: 'tampered' }).where(eq(auditLogs.id, id)),
    );
    const [row] = await db.select().from(auditLogs).where(eq(auditLogs.id, id));
    expect(row?.reason).toBeNull();
  });

  it('rejects DELETE', async () => {
    const id = await insertOneAuditRow();
    await expectAppendOnly(() => db.delete(auditLogs).where(eq(auditLogs.id, id)));
    expect(await db.select().from(auditLogs).where(eq(auditLogs.id, id))).toHaveLength(1);
  });

  it('rejects TRUNCATE', async () => {
    await insertOneAuditRow();
    await expectAppendOnly(() => db.execute(sql`TRUNCATE TABLE audit_logs`));
    expect(await db.select().from(auditLogs)).toHaveLength(1);
  });
});

describe('recordAudit inside withTransaction', () => {
  it('rolls back the audit entry together with the change when the transaction throws', async () => {
    const reference = `PRJ-${newId()}`.toUpperCase();
    const entityId = newId();
    const failure = new Error('boom');

    await expect(
      withTransaction(async (tx) => {
        await tx.insert(projects).values({ reference, name: 'Rolled back', slug: reference.toLowerCase() });
        await recordAudit(tx, entry({ action: 'project.created', entityId }));
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(await db.select().from(projects).where(eq(projects.reference, reference))).toHaveLength(
      0,
    );
    expect(await db.select().from(auditLogs).where(eq(auditLogs.entityId, entityId))).toHaveLength(
      0,
    );
  });

  it('persists the audit entry and the change when the transaction commits', async () => {
    const reference = `PRJ-${newId()}`.toUpperCase();
    const entityId = newId();

    await withTransaction(async (tx) => {
      await tx.insert(projects).values({ reference, name: 'Committed', slug: reference.toLowerCase() });
      await recordAudit(tx, entry({ action: 'project.created', entityId }));
    });

    expect(await db.select().from(projects).where(eq(projects.reference, reference))).toHaveLength(
      1,
    );
    expect(await db.select().from(auditLogs).where(eq(auditLogs.entityId, entityId))).toHaveLength(
      1,
    );
  });

  it('requires a transaction at the type level', () => {
    // The real assertions are the @ts-expect-error lines in typeLevelChecks.
    expect(typeof typeLevelChecks).toBe('function');
  });
});

describe('listAuditEntries', () => {
  it('filters by project and by entity, newest first, respecting page size', async () => {
    const projectA = await insertProject();
    const projectB = await insertProject();
    const actor = await insertUser();
    const entityX = newId();

    // Insert sequentially with distinct, increasing occurred_at.
    const base = Date.now();
    const seeded: { id: string; project: string; entity: string; at: number }[] = [];
    const plan = [
      { project: projectA, entity: entityX },
      { project: projectB, entity: newId() },
      { project: projectA, entity: newId() },
      { project: projectA, entity: entityX },
      { project: projectB, entity: entityX },
    ];
    for (const [i, item] of plan.entries()) {
      const at = base + i * 1000;
      const row = await withTransaction((tx) =>
        recordAudit(
          tx,
          entry({ projectId: item.project, entityId: item.entity, actorUserId: actor }),
        ),
      );
      // Pin occurred_at so ordering is deterministic. Uses the test-only
      // trigger bypass, because audit rows cannot otherwise be updated.
      await db.transaction(async (tx) => {
        await tx.execute(sql`ALTER TABLE audit_logs DISABLE TRIGGER USER`);
        await tx
          .update(auditLogs)
          .set({ occurredAt: new Date(at) })
          .where(eq(auditLogs.id, row.id));
        await tx.execute(sql`ALTER TABLE audit_logs ENABLE TRIGGER USER`);
      });
      seeded.push({ id: row.id, project: item.project, entity: item.entity, at });
    }
    const newestFirst = (rows: typeof seeded) =>
      [...rows].sort((a, b) => b.at - a.at).map((row) => row.id);

    const byProject = await listAuditEntries({ projectId: projectA });
    expect(byProject.items.map((row) => row.id)).toEqual(
      newestFirst(seeded.filter((row) => row.project === projectA)),
    );

    const byEntity = await listAuditEntries({ entity: { type: 'test_entity', id: entityX } });
    expect(byEntity.items.map((row) => row.id)).toEqual(
      newestFirst(seeded.filter((row) => row.entity === entityX)),
    );

    const page1 = await listAuditEntries({ projectId: projectA }, { limit: 2 });
    const page2 = await listAuditEntries({ projectId: projectA }, { limit: 2, offset: 2 });
    const expectedA = newestFirst(seeded.filter((row) => row.project === projectA));
    expect(page1.limit).toBe(2);
    expect(page1.items.map((row) => row.id)).toEqual(expectedA.slice(0, 2));
    expect(page2.items.map((row) => row.id)).toEqual(expectedA.slice(2, 4));

    const byActor = await listAuditEntries({ actorUserId: actor });
    expect(byActor.items).toHaveLength(seeded.length);
  });
});
