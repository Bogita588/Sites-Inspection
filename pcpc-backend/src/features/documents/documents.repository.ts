import { and, asc, desc, eq, exists, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { attachments } from '../../database/schema/attachments.js';
import { disciplines } from '../../database/schema/disciplines.js';
import { documentRevisions, documents } from '../../database/schema/documents.js';
import type { DocumentCategory, Visibility } from '../../shared/constants/database.js';

export type DocumentRow = typeof documents.$inferSelect;
export type RevisionRow = typeof documentRevisions.$inferSelect;

export async function insertDocument(values: typeof documents.$inferInsert, executor: DbExecutor = db): Promise<DocumentRow> {
  const [row] = await executor.insert(documents).values(values).returning();
  if (!row) throw new Error('Document insert returned no row');
  return row;
}

export async function findDocument(projectId: string, id: string, executor: DbExecutor = db): Promise<DocumentRow | null> {
  const [row] = await executor
    .select()
    .from(documents)
    .where(and(eq(documents.id, id), eq(documents.projectId, projectId), isNull(documents.deletedAt)))
    .limit(1);
  return row ?? null;
}

/**
 * Viewers who cannot see internal records only see documents that have at least one approved
 * (or superseded) revision, plus documents they created themselves.
 */
export async function listDocuments(
  projectId: string,
  scope: { visibilities: Visibility[]; includeUnapproved: boolean; viewerId: string },
  filter: { category?: DocumentCategory | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
): Promise<DocumentRow[]> {
  if (scope.visibilities.length === 0) return [];
  const hasApproved = exists(
    executor
      .select({ one: sql`1` })
      .from(documentRevisions)
      .where(and(eq(documentRevisions.documentId, documents.id), inArray(documentRevisions.status, ['approved', 'superseded']))),
  );
  return executor
    .select()
    .from(documents)
    .where(
      and(
        eq(documents.projectId, projectId),
        isNull(documents.deletedAt),
        inArray(documents.visibility, scope.visibilities),
        filter.category ? eq(documents.category, filter.category) : undefined,
        scope.includeUnapproved ? undefined : or(hasApproved, eq(documents.createdBy, scope.viewerId)),
      ),
    )
    .orderBy(desc(documents.createdAt), desc(documents.id))
    .limit(page.limit)
    .offset(page.offset);
}

/** Race-safe revision numbering: one UPDATE ... RETURNING, never MAX()+1. */
export async function nextRevisionNumber(documentId: string, executor: DbExecutor = db): Promise<number> {
  const [row] = await executor
    .update(documents)
    .set({ lastRevisionNumber: sql`${documents.lastRevisionNumber} + 1`, updatedAt: new Date() })
    .where(eq(documents.id, documentId))
    .returning({ n: documents.lastRevisionNumber });
  if (!row) throw new Error('Document not found while numbering a revision');
  return row.n;
}

export async function insertRevision(values: typeof documentRevisions.$inferInsert, executor: DbExecutor = db): Promise<RevisionRow> {
  const [row] = await executor.insert(documentRevisions).values(values).returning();
  if (!row) throw new Error('Revision insert returned no row');
  return row;
}

export async function listRevisions(documentId: string, executor: DbExecutor = db): Promise<RevisionRow[]> {
  return executor.select().from(documentRevisions).where(eq(documentRevisions.documentId, documentId)).orderBy(asc(documentRevisions.revisionNumber));
}

export async function listCurrentRevisions(documentIds: string[], executor: DbExecutor = db): Promise<RevisionRow[]> {
  if (documentIds.length === 0) return [];
  return executor
    .select()
    .from(documentRevisions)
    .where(and(inArray(documentRevisions.documentId, documentIds), eq(documentRevisions.isCurrent, true)));
}

export async function findRevision(documentId: string, revisionId: string, executor: DbExecutor = db): Promise<RevisionRow | null> {
  const [row] = await executor
    .select()
    .from(documentRevisions)
    .where(and(eq(documentRevisions.id, revisionId), eq(documentRevisions.documentId, documentId)))
    .limit(1);
  return row ?? null;
}

export async function supersedeCurrent(documentId: string, executor: DbExecutor = db): Promise<void> {
  await executor
    .update(documentRevisions)
    .set({ status: 'superseded', isCurrent: false, updatedAt: new Date(), version: sql`${documentRevisions.version} + 1` })
    .where(and(eq(documentRevisions.documentId, documentId), eq(documentRevisions.isCurrent, true)));
}

/** Compare-and-set: only a revision still under review can be decided. */
export async function decideRevision(
  id: string,
  decision: { status: 'approved' | 'rejected'; decidedBy: string; comment: string | null },
  executor: DbExecutor = db,
): Promise<RevisionRow | null> {
  const [row] = await executor
    .update(documentRevisions)
    .set({
      status: decision.status,
      isCurrent: decision.status === 'approved',
      decidedBy: decision.decidedBy,
      decidedAt: new Date(),
      decisionComment: decision.comment,
      updatedAt: new Date(),
      version: sql`${documentRevisions.version} + 1`,
    })
    .where(and(eq(documentRevisions.id, id), eq(documentRevisions.status, 'for_review')))
    .returning();
  return row ?? null;
}

export async function countUploadedFiles(projectId: string, revisionId: string, executor: DbExecutor = db): Promise<number> {
  const rows = await executor
    .select({ id: attachments.id })
    .from(attachments)
    .where(
      and(
        eq(attachments.projectId, projectId),
        eq(attachments.entityType, 'document_revision'),
        eq(attachments.entityId, revisionId),
        eq(attachments.status, 'uploaded'),
        isNull(attachments.deletedAt),
      ),
    );
  return rows.length;
}

export async function findDisciplineByKey(key: string, executor: DbExecutor = db) {
  const [row] = await executor.select({ id: disciplines.id }).from(disciplines).where(eq(disciplines.key, key)).limit(1);
  return row ?? null;
}
