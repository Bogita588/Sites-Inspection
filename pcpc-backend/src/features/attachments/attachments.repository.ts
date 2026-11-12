import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { attachments } from '../../database/schema/attachments.js';
import { documentRevisions, documents } from '../../database/schema/documents.js';
import { defects } from '../../database/schema/quality.js';
import { instructions, observations, siteVisits } from '../../database/schema/site-operations.js';
import type { AttachmentEntityType } from '../../shared/constants/database.js';

export type AttachmentRow = typeof attachments.$inferSelect;
export type NewAttachment = typeof attachments.$inferInsert;

export async function insertAttachment(values: NewAttachment, executor: DbExecutor = db): Promise<AttachmentRow> {
  const [row] = await executor.insert(attachments).values(values).returning();
  if (!row) throw new Error('Attachment insert returned no row');
  return row;
}

export async function findAttachment(projectId: string, id: string, executor: DbExecutor = db): Promise<AttachmentRow | null> {
  const [row] = await executor
    .select()
    .from(attachments)
    .where(and(eq(attachments.id, id), eq(attachments.projectId, projectId), isNull(attachments.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function findByClientId(uploadedBy: string, clientId: string, executor: DbExecutor = db): Promise<AttachmentRow | null> {
  const [row] = await executor
    .select()
    .from(attachments)
    .where(and(eq(attachments.uploadedBy, uploadedBy), eq(attachments.clientId, clientId), isNull(attachments.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listForEntity(
  projectId: string,
  entityType: AttachmentEntityType,
  entityId: string,
  kind?: string | undefined,
  executor: DbExecutor = db,
): Promise<AttachmentRow[]> {
  return executor
    .select()
    .from(attachments)
    .where(
      and(
        eq(attachments.projectId, projectId),
        eq(attachments.entityType, entityType),
        eq(attachments.entityId, entityId),
        eq(attachments.status, 'uploaded'),
        kind ? eq(attachments.kind, kind) : undefined,
        isNull(attachments.deletedAt),
      ),
    )
    .orderBy(asc(attachments.createdAt), asc(attachments.id));
}

/** Compare-and-set on status so a confirm cannot run twice. */
export async function markStatus(
  id: string,
  from: 'pending',
  to: 'uploaded' | 'rejected',
  executor: DbExecutor = db,
): Promise<AttachmentRow | null> {
  const [row] = await executor
    .update(attachments)
    .set({
      status: to,
      confirmedAt: to === 'uploaded' ? new Date() : null,
      updatedAt: new Date(),
      version: sql`${attachments.version} + 1`,
    })
    .where(and(eq(attachments.id, id), eq(attachments.status, from)))
    .returning();
  return row ?? null;
}

/** The record the evidence belongs to: its visibility and whether it is still a draft. Null when missing. */
export async function findParent(
  projectId: string,
  entityType: AttachmentEntityType,
  entityId: string,
  executor: DbExecutor = db,
): Promise<{ visibility: string; isDraft: boolean; ownerUserId: string | null } | null> {
  if (entityType === 'observation') {
    const [row] = await executor
      .select({ visibility: observations.visibility })
      .from(observations)
      .where(and(eq(observations.id, entityId), eq(observations.projectId, projectId), isNull(observations.deletedAt)))
      .limit(1);
    return row ? { visibility: row.visibility, isDraft: false, ownerUserId: null } : null;
  }
  if (entityType === 'instruction') {
    const [row] = await executor
      .select({ visibility: instructions.visibility, status: instructions.status })
      .from(instructions)
      .where(and(eq(instructions.id, entityId), eq(instructions.projectId, projectId), isNull(instructions.deletedAt)))
      .limit(1);
    return row ? { visibility: row.visibility, isDraft: row.status === 'draft', ownerUserId: null } : null;
  }
  if (entityType === 'site_visit') {
    // Files on the visit itself (for example a photo of the paper SIM page) are for every party on the project.
    const [row] = await executor
      .select({ requestedBy: siteVisits.requestedBy })
      .from(siteVisits)
      .where(and(eq(siteVisits.id, entityId), eq(siteVisits.projectId, projectId), isNull(siteVisits.deletedAt)))
      .limit(1);
    return row ? { visibility: 'all_parties', isDraft: false, ownerUserId: row.requestedBy } : null;
  }
  if (entityType === 'document_revision') {
    const [row] = await executor
      .select({ visibility: documents.visibility, status: documentRevisions.status, createdBy: documentRevisions.createdBy })
      .from(documentRevisions)
      .innerJoin(documents, eq(documents.id, documentRevisions.documentId))
      .where(and(eq(documentRevisions.id, entityId), eq(documentRevisions.projectId, projectId), isNull(documents.deletedAt)))
      .limit(1);
    // A revision still under review is a draft: only internal viewers and its creator may touch its files.
    return row ? { visibility: row.visibility, isDraft: row.status === 'for_review', ownerUserId: row.createdBy } : null;
  }
  const [row] = await executor
    .select({ visibility: defects.visibility })
    .from(defects)
    .where(and(eq(defects.id, entityId), eq(defects.projectId, projectId), isNull(defects.deletedAt)))
    .limit(1);
  return row ? { visibility: row.visibility, isDraft: false, ownerUserId: null } : null;
}

/** The uploaded files of several records of one type, in one query. */
export async function listUploadedForEntities(
  projectId: string,
  entityType: AttachmentEntityType,
  entityIds: string[],
  executor: DbExecutor = db,
): Promise<AttachmentRow[]> {
  if (entityIds.length === 0) return [];
  return executor
    .select()
    .from(attachments)
    .where(and(eq(attachments.projectId, projectId), eq(attachments.entityType, entityType), inArray(attachments.entityId, entityIds), eq(attachments.status, 'uploaded'), isNull(attachments.deletedAt)))
    .orderBy(asc(attachments.createdAt), asc(attachments.id));
}
