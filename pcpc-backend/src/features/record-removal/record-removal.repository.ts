import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { instructions, observations, suggestions } from '../../database/schema/site-operations.js';
import { users } from '../../database/schema/users.js';
import type { RecordKind } from './record-removal.validation.js';

const table = (kind: RecordKind) => (kind === 'observation' ? observations : suggestions);

export interface RecordRow {
  id: string;
  reference: string;
  description: string;
  deletedAt: Date | null;
}

export async function findRecord(projectId: string, kind: RecordKind, id: string, removed: boolean, executor: DbExecutor = db): Promise<RecordRow | null> {
  const t = table(kind);
  const [row] = await executor
    .select({ id: t.id, reference: t.reference, description: t.description, deletedAt: t.deletedAt })
    .from(t)
    .where(and(eq(t.id, id), eq(t.projectId, projectId), removed ? isNotNull(t.deletedAt) : isNull(t.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** Instructions written from this record. A record that led to an instruction stays, so the instruction keeps its source. */
export async function countLinkedInstructions(kind: RecordKind, id: string, executor: DbExecutor = db): Promise<number> {
  const column = kind === 'observation' ? instructions.observationId : instructions.suggestionId;
  const [row] = await executor.select({ n: sql<number>`count(*)::int` }).from(instructions).where(and(eq(column, id), isNull(instructions.deletedAt)));
  return row?.n ?? 0;
}

export async function setRemoved(projectId: string, kind: RecordKind, id: string, removed: boolean, executor: DbExecutor = db): Promise<boolean> {
  const t = table(kind);
  const rows = await executor
    .update(t)
    .set({ deletedAt: removed ? new Date() : null, updatedAt: new Date(), version: sql`${t.version} + 1` })
    .where(and(eq(t.id, id), eq(t.projectId, projectId), removed ? isNull(t.deletedAt) : isNotNull(t.deletedAt)))
    .returning({ id: t.id });
  return rows.length > 0;
}

export async function listRemoved(projectId: string, kind: RecordKind, executor: DbExecutor = db) {
  const t = table(kind);
  return executor
    .select({ id: t.id, reference: t.reference, description: t.description, deletedAt: t.deletedAt, recordedByName: users.fullName })
    .from(t)
    .innerJoin(users, eq(users.id, t.recordedBy))
    .where(and(eq(t.projectId, projectId), isNotNull(t.deletedAt)))
    .orderBy(desc(t.deletedAt));
}
