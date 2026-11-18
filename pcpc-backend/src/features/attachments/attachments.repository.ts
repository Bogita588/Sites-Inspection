import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { attachments } from '../../database/schema/attachments.js';
import { documentRevisions, documents } from '../../database/schema/documents.js';
import { extensionRequests, progressReports } from '../../database/schema/progress.js';
import { projects } from '../../database/schema/projects.js';
import { instructions, observations, siteVisits, suggestions } from '../../database/schema/site-operations.js';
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

/** Records that a photo's smaller sizes exist. Compare-and-set, so two processors cannot both claim it. */
export async function markProcessed(
  id: string,
  values: { width: number; height: number; placeholder: string },
  executor: DbExecutor = db,
): Promise<AttachmentRow | null> {
  const [row] = await executor
    .update(attachments)
    .set({ ...values, processedAt: new Date() })
    .where(and(eq(attachments.id, id), isNull(attachments.processedAt)))
    .returning();
  return row ?? null;
}

/** Uploaded photos still without smaller sizes, oldest first, after the given id (for the backfill). */
export async function listUnprocessedImages(afterId: string | null, limit: number, mimeTypes: readonly string[], executor: DbExecutor = db): Promise<AttachmentRow[]> {
  return executor
    .select()
    .from(attachments)
    .where(
      and(
        eq(attachments.status, 'uploaded'),
        isNull(attachments.processedAt),
        isNull(attachments.deletedAt),
        inArray(attachments.mimeType, [...mimeTypes]),
        afterId ? sql`${attachments.id} > ${afterId}` : undefined,
      ),
    )
    .orderBy(asc(attachments.id))
    .limit(limit);
}

/** The reference of a project (PRJ-0012), for the name a downloaded file is given. */
export async function projectReference(projectId: string, executor: DbExecutor = db): Promise<string | null> {
  const [row] = await executor.select({ reference: projects.reference }).from(projects).where(eq(projects.id, projectId)).limit(1);
  return row?.reference ?? null;
}

/** Which file of its record this one is (1 for the first uploaded), for the name a downloaded file is given. */
export async function positionInRecord(row: AttachmentRow, executor: DbExecutor = db): Promise<number> {
  const [result] = await executor
    .select({ n: sql<number>`count(*)::int` })
    .from(attachments)
    .where(
      and(
        eq(attachments.projectId, row.projectId),
        eq(attachments.entityType, row.entityType),
        eq(attachments.entityId, row.entityId),
        eq(attachments.status, 'uploaded'),
        isNull(attachments.deletedAt),
        sql`(${attachments.createdAt}, ${attachments.id}) <= (${row.createdAt}, ${row.id})`,
      ),
    );
  return Math.max(1, result?.n ?? 1);
}

/** What the files of a record need to know about it. */
export interface ParentInfo {
  visibility: string;
  isDraft: boolean;
  ownerUserId: string | null;
  /** Set when files can no longer be added: the reason, in words the person will read. */
  lockedReason?: string;
  /** Only the owner may add files (a report or a request belongs to the person who wrote it). */
  ownerOnlyWrites?: boolean;
  /** An instruction's status: decides whether the person who attached a file may still take it back. */
  status?: string;
  /** An observation's inspection is closed: its files are part of the closed record. */
  inspectionClosed?: boolean;
}

/** The record the evidence belongs to: its visibility and whether it is still a draft. Null when missing. */
export async function findParent(
  projectId: string,
  entityType: AttachmentEntityType,
  entityId: string,
  executor: DbExecutor = db,
): Promise<ParentInfo | null> {
  if (entityType === 'observation') {
    const [row] = await executor
      .select({ visibility: observations.visibility, visitStatus: siteVisits.status })
      .from(observations)
      .leftJoin(siteVisits, eq(siteVisits.id, observations.siteVisitId))
      .where(and(eq(observations.id, entityId), eq(observations.projectId, projectId), isNull(observations.deletedAt)))
      .limit(1);
    return row ? { visibility: row.visibility, isDraft: false, ownerUserId: null, inspectionClosed: ['closed', 'completed'].includes(row.visitStatus ?? '') } : null;
  }
  if (entityType === 'instruction') {
    const [row] = await executor
      .select({ visibility: instructions.visibility, status: instructions.status })
      .from(instructions)
      .where(and(eq(instructions.id, entityId), eq(instructions.projectId, projectId), isNull(instructions.deletedAt)))
      .limit(1);
    return row ? { visibility: row.visibility, isDraft: row.status === 'draft', ownerUserId: null, status: row.status } : null;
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
  if (entityType === 'progress_report') {
    const [row] = await executor
      .select({ visibility: progressReports.visibility, status: progressReports.status, createdBy: progressReports.createdBy })
      .from(progressReports)
      .where(and(eq(progressReports.id, entityId), eq(progressReports.projectId, projectId), isNull(progressReports.deletedAt)))
      .limit(1);
    if (!row) return null;
    const editable = row.status === 'draft' || row.status === 'returned';
    return {
      visibility: row.visibility,
      isDraft: editable,
      ownerUserId: row.createdBy,
      ownerOnlyWrites: true,
      ...(editable ? {} : { lockedReason: row.status === 'signed_off' ? 'This report is signed off, so its files are locked.' : 'This report has been submitted, so its files can no longer be changed.' }),
    };
  }
  if (entityType === 'suggestion') {
    const [row] = await executor
      .select({ visibility: suggestions.visibility, status: suggestions.status, recordedBy: suggestions.recordedBy })
      .from(suggestions)
      .where(and(eq(suggestions.id, entityId), eq(suggestions.projectId, projectId), isNull(suggestions.deletedAt)))
      .limit(1);
    if (!row) return null;
    return {
      visibility: row.visibility,
      isDraft: false,
      ownerUserId: row.recordedBy,
      ownerOnlyWrites: true,
      ...(row.status === 'submitted' ? {} : { lockedReason: 'This suggestion has been decided, so its files can no longer be changed.' }),
    };
  }
  if (entityType === 'extension_request') {
    const [row] = await executor
      .select({ visibility: extensionRequests.visibility, status: extensionRequests.status, requestedBy: extensionRequests.requestedBy })
      .from(extensionRequests)
      .where(and(eq(extensionRequests.id, entityId), eq(extensionRequests.projectId, projectId), isNull(extensionRequests.deletedAt)))
      .limit(1);
    if (!row) return null;
    return {
      visibility: row.visibility,
      isDraft: false,
      ownerUserId: row.requestedBy,
      ownerOnlyWrites: true,
      ...(row.status === 'requested' ? {} : { lockedReason: 'This request has been decided or withdrawn, so its files can no longer be changed.' }),
    };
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
  return null;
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

/** How many confirmed files this person has attached to a record. A verifier must have attached their evidence before verifying. */
export async function countUploadedBy(projectId: string, entityType: AttachmentEntityType, entityId: string, userId: string, executor: DbExecutor = db): Promise<number> {
  const [row] = await executor
    .select({ count: sql<number>`count(*)::int` })
    .from(attachments)
    .where(and(eq(attachments.projectId, projectId), eq(attachments.entityType, entityType), eq(attachments.entityId, entityId), eq(attachments.uploadedBy, userId), eq(attachments.status, 'uploaded'), isNull(attachments.deletedAt)));
  return Number(row?.count ?? 0);
}

/**
 * Takes a file back. Soft: the row stays (with who and when in the audit trail) and the bytes stay in storage, but the file disappears from
 * every list and can no longer be downloaded. The device id is freed so the same file can be registered again.
 */
export async function softDelete(projectId: string, id: string, executor: DbExecutor = db): Promise<boolean> {
  const rows = await executor
    .update(attachments)
    .set({ deletedAt: new Date(), clientId: null, updatedAt: new Date(), version: sql`${attachments.version} + 1` })
    .where(and(eq(attachments.projectId, projectId), eq(attachments.id, id), isNull(attachments.deletedAt)))
    .returning({ id: attachments.id });
  return rows.length > 0;
}

/** Corrects the details of one attachment (a page of the paper manual: its number, and who signed it). */
export async function updateAttachmentDetails(projectId: string, id: string, changes: Partial<NewAttachment>, executor: DbExecutor = db): Promise<AttachmentRow | null> {
  const [row] = await executor
    .update(attachments)
    .set({ ...changes, updatedAt: new Date() })
    .where(and(eq(attachments.projectId, projectId), eq(attachments.id, id), isNull(attachments.deletedAt)))
    .returning();
  return row ?? null;
}

export interface PaperPageSummary {
  /** How many pages of the paper manual are filed on the visit. */
  pages: number;
  /** The first page (by its number, then by when it was filed): what the list shows as the cover. */
  coverAttachmentId: string | null;
  /** What the cover's links are made from. Internal: the service turns it into links. */
  cover: Pick<AttachmentRow, 'storageKey' | 'width' | 'height' | 'placeholder' | 'processedAt'> | null;
}

/** For each of these visits, how many paper-manual pages are filed, and which one is the cover. */
export async function paperPageSummaries(projectId: string, visitIds: string[], executor: DbExecutor = db): Promise<Map<string, PaperPageSummary>> {
  const result = new Map<string, PaperPageSummary>();
  if (visitIds.length === 0) return result;
  const rows = await executor
    .select({ id: attachments.id, entityId: attachments.entityId, mimeType: attachments.mimeType, storageKey: attachments.storageKey, width: attachments.width, height: attachments.height, placeholder: attachments.placeholder, processedAt: attachments.processedAt })
    .from(attachments)
    .where(
      and(
        eq(attachments.projectId, projectId),
        eq(attachments.entityType, 'site_visit'),
        inArray(attachments.entityId, visitIds),
        eq(attachments.kind, 'sim_page'),
        eq(attachments.status, 'uploaded'),
        isNull(attachments.deletedAt),
      ),
    )
    .orderBy(sql`${attachments.simPageNumber} asc nulls last`, asc(attachments.createdAt));
  for (const row of rows) {
    const entry = result.get(row.entityId) ?? { pages: 0, coverAttachmentId: null, cover: null };
    entry.pages += 1;
    // A photo makes a better cover than a PDF.
    if (!entry.coverAttachmentId && row.mimeType.startsWith('image/')) {
      entry.coverAttachmentId = row.id;
      entry.cover = row;
    }
    result.set(row.entityId, entry);
  }
  return result;
}
