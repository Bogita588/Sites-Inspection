import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { attachments } from '../../database/schema/attachments.js';
import { documentRevisions, documents } from '../../database/schema/documents.js';
import { extensionRequests, progressReports } from '../../database/schema/progress.js';
import { projects } from '../../database/schema/projects.js';
import { users } from '../../database/schema/users.js';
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
      .select({ visibility: instructions.visibility, status: instructions.status, createdBy: instructions.createdBy })
      .from(instructions)
      .where(and(eq(instructions.id, entityId), eq(instructions.projectId, projectId), isNull(instructions.deletedAt)))
      .limit(1);
    // The author reaches their own draft's files, whatever side of the project they sit on (a clerk of works writes from the client's side).
    return row ? { visibility: row.visibility, isDraft: row.status === 'draft', ownerUserId: row.createdBy, status: row.status } : null;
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

// ---- the Docs folders: every file of a project, grouped by where it came from ---------------------------------------------------------

export const FILE_FOLDERS = ['observations', 'instructions', 'reports_contractor', 'reports_clerk_of_works', 'sim_pages', 'suggestions'] as const;
export type FileFolder = (typeof FILE_FOLDERS)[number];

/** Who is looking, and which audiences they may see for each kind of record. */
export interface FolderScope {
  viewerId: string;
  /** Audiences visible under the document rights (observations, instructions, pages of the paper manual). */
  documents: string[];
  /** Audiences visible under the suggestion rights. */
  suggestions: string[];
  /** Audiences visible under the progress rights. */
  progress: string[];
  /** The contractor and the clerk of works write reports and see only their own. */
  ownReportsOnly: boolean;
}

export interface FolderFilters {
  recordId?: string | undefined;
  visitId?: string | undefined;
  /** Inclusive day range on the day the file was added. */
  from?: string | undefined;
  to?: string | undefined;
}

/**
 * A file is listed only when its record may be seen by the viewer, by the same rules as the record's own list. Nothing here is looser:
 * a draft instruction is for PLENG, a report is its author's own until sent (and the contractor's and the clerk of works' never meet),
 * and a suggestion follows the suggestion rights.
 */
function visibleFile(scope: FolderScope): SQL {
  return or(
    and(eq(attachments.entityType, 'observation'), isNotNull(observations.id), isNull(observations.deletedAt), inArray(observations.visibility, scope.documents)),
    and(
      eq(attachments.entityType, 'instruction'),
      isNotNull(instructions.id),
      isNull(instructions.deletedAt),
      inArray(instructions.visibility, scope.documents),
      scope.documents.includes('internal') ? undefined : ne(instructions.status, 'draft'),
    ),
    and(eq(attachments.entityType, 'site_visit'), isNotNull(siteVisits.id), isNull(siteVisits.deletedAt), scope.documents.includes('all_parties') ? undefined : sql`false`),
    and(
      eq(attachments.entityType, 'suggestion'),
      isNotNull(suggestions.id),
      isNull(suggestions.deletedAt),
      or(inArray(suggestions.visibility, scope.suggestions), eq(suggestions.recordedBy, scope.viewerId)),
    ),
    and(
      eq(attachments.entityType, 'progress_report'),
      isNotNull(progressReports.id),
      isNull(progressReports.deletedAt),
      scope.ownReportsOnly
        ? eq(progressReports.createdBy, scope.viewerId)
        : or(
            and(inArray(progressReports.status, ['submitted', 'signed_off']), inArray(progressReports.visibility, scope.progress)),
            eq(progressReports.createdBy, scope.viewerId),
          ),
    ),
  )!;
}

function inFolder(folder: FileFolder): SQL {
  switch (folder) {
    case 'observations':
      return and(eq(attachments.entityType, 'observation'), ne(attachments.kind, 'sim_page'))!;
    case 'instructions':
      return and(eq(attachments.entityType, 'instruction'), ne(attachments.kind, 'sim_page'))!;
    case 'sim_pages':
      return eq(attachments.kind, 'sim_page');
    case 'suggestions':
      return eq(attachments.entityType, 'suggestion');
    case 'reports_contractor':
      return and(eq(attachments.entityType, 'progress_report'), eq(progressReports.authorOrganisationRole, 'contractor'))!;
    case 'reports_clerk_of_works':
      return and(eq(attachments.entityType, 'progress_report'), ne(progressReports.authorOrganisationRole, 'contractor'))!;
  }
}

/** The record a file belongs to, as the Docs folders show it. */
export interface FolderFile {
  attachment: AttachmentRow;
  record: { type: AttachmentEntityType; id: string; reference: string | null; label: string | null; visitId: string | null };
}

const joined = () =>
  db
    .select({
      attachment: attachments,
      observationRef: observations.reference,
      observationText: observations.description,
      observationVisit: observations.siteVisitId,
      instructionRef: instructions.reference,
      instructionTitle: instructions.title,
      instructionVisit: instructions.siteVisitId,
      visitRef: siteVisits.reference,
      visitPurpose: siteVisits.purpose,
      suggestionRef: suggestions.reference,
      suggestionText: suggestions.description,
      suggestionVisit: suggestions.siteVisitId,
      reportRef: progressReports.reference,
      reportStart: progressReports.periodStart,
      reportEnd: progressReports.periodEnd,
    })
    .from(attachments)
    .leftJoin(observations, and(eq(attachments.entityType, 'observation'), eq(observations.id, attachments.entityId)))
    .leftJoin(instructions, and(eq(attachments.entityType, 'instruction'), eq(instructions.id, attachments.entityId)))
    .leftJoin(siteVisits, and(eq(attachments.entityType, 'site_visit'), eq(siteVisits.id, attachments.entityId)))
    .leftJoin(suggestions, and(eq(attachments.entityType, 'suggestion'), eq(suggestions.id, attachments.entityId)))
    .leftJoin(progressReports, and(eq(attachments.entityType, 'progress_report'), eq(progressReports.id, attachments.entityId)));

function visitOf(): SQL {
  return sql`coalesce(${observations.siteVisitId}, ${instructions.siteVisitId}, ${suggestions.siteVisitId}, ${siteVisits.id})`;
}

function conditions(projectId: string, scope: FolderScope, folder: FileFolder | null, filters: FolderFilters): SQL {
  return and(
    eq(attachments.projectId, projectId),
    eq(attachments.status, 'uploaded'),
    isNull(attachments.deletedAt),
    visibleFile(scope),
    folder ? inFolder(folder) : undefined,
    filters.recordId ? eq(attachments.entityId, filters.recordId) : undefined,
    filters.visitId ? sql`${visitOf()} = ${filters.visitId}` : undefined,
    filters.from ? gte(attachments.createdAt, new Date(`${filters.from}T00:00:00.000Z`)) : undefined,
    filters.to ? lt(attachments.createdAt, new Date(new Date(`${filters.to}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000)) : undefined,
  )!;
}

async function countWhere(where: SQL): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(attachments)
    .leftJoin(observations, and(eq(attachments.entityType, 'observation'), eq(observations.id, attachments.entityId)))
    .leftJoin(instructions, and(eq(attachments.entityType, 'instruction'), eq(instructions.id, attachments.entityId)))
    .leftJoin(siteVisits, and(eq(attachments.entityType, 'site_visit'), eq(siteVisits.id, attachments.entityId)))
    .leftJoin(suggestions, and(eq(attachments.entityType, 'suggestion'), eq(suggestions.id, attachments.entityId)))
    .leftJoin(progressReports, and(eq(attachments.entityType, 'progress_report'), eq(progressReports.id, attachments.entityId)))
    .where(where);
  return row?.n ?? 0;
}

/** How many files each folder holds for this viewer. */
export async function countFolders(projectId: string, scope: FolderScope): Promise<Record<FileFolder, number>> {
  const counts = await Promise.all(FILE_FOLDERS.map((folder) => countWhere(conditions(projectId, scope, folder, {}))));
  return Object.fromEntries(FILE_FOLDERS.map((folder, index) => [folder, counts[index]!])) as Record<FileFolder, number>;
}

export async function listFolder(
  projectId: string,
  scope: FolderScope,
  folder: FileFolder,
  filters: FolderFilters,
  page: { limit: number; offset: number },
): Promise<{ rows: FolderFile[]; total: number }> {
  const where = conditions(projectId, scope, folder, filters);
  const total = await countWhere(where);
  const rows = await joined().where(where).orderBy(desc(attachments.createdAt), desc(attachments.id)).limit(page.limit).offset(page.offset);
  const short = (text: string | null) => (text === null ? null : text.length > 80 ? `${text.slice(0, 79).trimEnd()}…` : text);
  return {
    total,
    rows: rows.map((row) => {
      const type = row.attachment.entityType as AttachmentEntityType;
      const visitId = row.observationVisit ?? row.instructionVisit ?? row.suggestionVisit ?? (type === 'site_visit' ? row.attachment.entityId : null);
      const record =
        type === 'observation'
          ? { reference: row.observationRef, label: short(row.observationText) }
          : type === 'instruction'
            ? { reference: row.instructionRef, label: short(row.instructionTitle) }
            : type === 'site_visit'
              ? { reference: row.visitRef, label: short(row.visitPurpose) }
              : type === 'suggestion'
                ? { reference: row.suggestionRef, label: short(row.suggestionText) }
                : { reference: row.reportRef, label: row.reportStart && row.reportEnd ? `${row.reportStart} to ${row.reportEnd}` : null };
      return { attachment: row.attachment, record: { type, id: row.attachment.entityId, visitId, ...record } };
    }),
  };
}

/** Files taken down in the last window, newest first, with who attached them. For the manager's "Recently removed" list. */
export async function listRemoved(projectId: string, since: Date, executor: DbExecutor = db) {
  return executor
    .select({
      id: attachments.id,
      entityType: attachments.entityType,
      entityId: attachments.entityId,
      originalFilename: attachments.originalFilename,
      mimeType: attachments.mimeType,
      kind: attachments.kind,
      deletedAt: attachments.deletedAt,
      uploadedByName: users.fullName,
    })
    .from(attachments)
    .innerJoin(users, eq(users.id, attachments.uploadedBy))
    .where(and(eq(attachments.projectId, projectId), isNotNull(attachments.deletedAt), isNull(attachments.purgedAt), gte(attachments.deletedAt, since)))
    .orderBy(desc(attachments.deletedAt));
}

export async function findRemoved(projectId: string, id: string, since: Date, executor: DbExecutor = db): Promise<AttachmentRow | null> {
  const [row] = await executor
    .select()
    .from(attachments)
    .where(and(eq(attachments.id, id), eq(attachments.projectId, projectId), isNotNull(attachments.deletedAt), isNull(attachments.purgedAt), gte(attachments.deletedAt, since)))
    .limit(1);
  return row ?? null;
}

export async function restoreRemoved(projectId: string, id: string, executor: DbExecutor = db): Promise<boolean> {
  const rows = await executor
    .update(attachments)
    .set({ deletedAt: null, updatedAt: new Date(), version: sql`${attachments.version} + 1` })
    .where(and(eq(attachments.projectId, projectId), eq(attachments.id, id), isNotNull(attachments.deletedAt), isNull(attachments.purgedAt)))
    .returning({ id: attachments.id });
  return rows.length > 0;
}

/** Removed files whose window has passed and whose stored copy is still there. */
export async function listPurgeable(cutoff: Date, limit: number, executor: DbExecutor = db): Promise<AttachmentRow[]> {
  return executor
    .select()
    .from(attachments)
    .where(and(isNotNull(attachments.deletedAt), isNull(attachments.purgedAt), lt(attachments.deletedAt, cutoff)))
    .orderBy(asc(attachments.deletedAt))
    .limit(limit);
}

export async function markPurged(id: string, executor: DbExecutor = db): Promise<void> {
  await executor.update(attachments).set({ purgedAt: new Date() }).where(and(eq(attachments.id, id), isNull(attachments.purgedAt)));
}
