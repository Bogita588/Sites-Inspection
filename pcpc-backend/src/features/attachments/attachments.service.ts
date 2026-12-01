import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { withTransaction } from '../../database/transaction.js';
import { getStorage } from '../../infrastructure/storage/index.js';
import type { AttachmentEntityType, Visibility } from '../../shared/constants/database.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { mapLimit } from '../../shared/utils/map-limit.js';
import { newId } from '../../shared/utils/uuid.js';
import { recordAudit } from '../audit-logs/index.js';
import { can, getVisibleVisibilities } from '../authorization/index.js';
import { assertSimOpen, assertSimWriter } from '../sim-access/index.js';
import { BYTES_PER_MB, RESTORE_WINDOW_MS, VIEW_LINK_WINDOW_SECONDS, isVideo } from './attachments.constants.js';
import { imageForPdf, processAttachmentImage, variantKey, type PdfImage } from './attachments.images.js';
import * as repo from './attachments.repository.js';
import type { FilesQuery, ListQuery, RegisterInput, TakeDownInput, UpdatePageInput } from './attachments.validation.js';

/** Never reveals where the file lives in storage, and drops storage-only fields. */
function publicAttachment(row: repo.AttachmentRow) {
  return Object.fromEntries(
    Object.entries(row).filter(([key]) => key !== 'deletedAt' && key !== 'storageKey'),
  ) as Omit<repo.AttachmentRow, 'deletedAt' | 'storageKey'>;
}

/** Links to the sizes of a photo, for showing it. Present only once the smaller sizes exist. */
interface ImageLinks {
  thumbUrl: string;
  mediumUrl: string;
  largeUrl: string;
}
type LinkSource = Pick<repo.AttachmentRow, 'storageKey' | 'processedAt'>;

async function imageLinks(row: LinkSource): Promise<ImageLinks | null> {
  if (!row.processedAt) return null;
  const storage = getStorage();
  const view = (key: string) => storage.createViewUrl({ key, windowSeconds: VIEW_LINK_WINDOW_SECONDS });
  const [thumbUrl, mediumUrl, largeUrl] = await Promise.all([view(variantKey(row.storageKey, 'thumb')), view(variantKey(row.storageKey, 'medium')), view(row.storageKey)]);
  return { thumbUrl, mediumUrl, largeUrl };
}

/**
 * The record with, for a photo that has its smaller sizes, ready-made links to them, so a whole screen of photos needs no further request
 * to the API. Only handed to people who may see the record (every caller has checked that).
 */
async function withLinks(row: repo.AttachmentRow) {
  return { ...publicAttachment(row), ...(await imageLinks(row)) };
}

export interface RequestMeta {
  requestId: string;
  /** Set when the person acted through a link in an email instead of signing in; it is written on the audit entry. */
  channel?: 'email_link' | 'guest_page';
}

/** A parent the viewer may not see looks the same as one that does not exist. */
async function requireVisibleParent(
  actor: AuthContext,
  projectId: string,
  entityType: AttachmentEntityType,
  entityId: string,
  permission: 'document:view' | 'document:upload',
): Promise<repo.ParentInfo> {
  // Files on a client's suggestion follow the suggestion rights (the client holds no document rights); every other record follows the document rights.
  const asSuggestion = entityType === 'suggestion';
  const effective = asSuggestion ? (permission === 'document:upload' ? 'suggestion:create' : 'suggestion:view') : permission;
  if (!asSuggestion && permission === 'document:upload' && !(await can(actor.userId, 'document:upload', { projectId }))) throw new ForbiddenError();
  const parent = await repo.findParent(projectId, entityType, entityId);
  if (!parent) throw new NotFoundError('Record not found');
  const visibilities = await getVisibleVisibilities(actor.userId, effective, projectId);
  // The person who wrote a report or a request always reaches its files, whichever organisation they belong to.
  const isOwner = Boolean(parent.ownerOnlyWrites) && parent.ownerUserId === actor.userId;
  // The contractor and the clerk of works never see each other's reports, or their files, in any state.
  if (entityType === 'progress_report' && !isOwner && (await can(actor.userId, 'progress:submit', { projectId }))) throw new NotFoundError('Record not found');
  const allowed = isOwner || (visibilities.includes(parent.visibility as Visibility) && (!parent.isDraft || visibilities.includes('internal') || parent.ownerUserId === actor.userId));
  if (!allowed) throw new NotFoundError('Record not found');
  return parent;
}

function uploadInstructions(row: repo.AttachmentRow, url: string) {
  return {
    url,
    method: 'PUT',
    headers: { 'content-type': row.mimeType },
    expiresInSeconds: env.UPLOAD_URL_TTL_SECONDS,
  };
}

/**
 * Step 1 of 2. Records the file and returns a short-lived upload URL. Safe to retry:
 * the same clientId from the same user returns the same record.
 */
export async function register(actor: AuthContext, projectId: string, input: RegisterInput, meta: RequestMeta) {
  const storage = getStorage();

  if (input.clientId) {
    const existing = await repo.findByClientId(actor.userId, input.clientId);
    if (existing) {
      if (existing.projectId !== projectId) throw new ConflictError('This file was already added to a different project. Reload the page and try again.');
      const upload =
        existing.status === 'pending'
          ? uploadInstructions(
              existing,
              await storage.createUploadUrl({ key: existing.storageKey, contentType: existing.mimeType, expiresInSeconds: env.UPLOAD_URL_TTL_SECONDS }),
            )
          : null;
      return { created: false, attachment: publicAttachment(existing), upload };
    }
  }

  const parent = await requireVisibleParent(actor, projectId, input.entityType, input.entityId, 'document:upload');
  // A report or a request belongs to the person who wrote it, and is closed to files once it has been sent or decided.
  if (parent.lockedReason) throw new ConflictError(parent.lockedReason);
  // An observation's files are part of the record once its inspection is closed (taking one back is refused for the same reason).
  if (input.entityType === 'observation' && parent.inspectionClosed) throw new ConflictError('This inspection is closed, so files can no longer be added.');
  if (parent.ownerOnlyWrites && parent.ownerUserId !== actor.userId) throw new ForbiddenError('Only the person who wrote this can add files to it');
  // Filing a page of the paper manual is a right of the people who file it (consultants, the project manager, the clerk of works), while the
  // inspection is open. Other files on an inspection follow who writes on its page.
  if (input.kind === 'sim_page' && !(await can(actor.userId, 'sim_page:upload', { projectId }))) throw new ForbiddenError();
  if (input.entityType === 'site_visit') {
    if (input.kind === 'sim_page') await assertSimOpen(projectId, input.entityId);
    else await assertSimWriter(actor, projectId, input.entityId);
  }

  const id = newId();
  // The key never contains the user's filename, so nothing user-controlled reaches the storage path.
  const storageKey = `projects/${projectId}/attachments/${id}`;
  const row = await withTransaction(async (tx) => {
    const inserted = await repo.insertAttachment(
      {
        id,
        projectId,
        entityType: input.entityType,
        entityId: input.entityId,
        storageKey,
        originalFilename: input.filename,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        checksumSha256: input.checksumSha256?.toLowerCase() ?? null,
        clientId: input.clientId ?? null,
        caption: input.caption ?? null,
        kind: input.kind,
        simPageNumber: input.simPageNumber ?? null,
        signatoryName: input.signatoryName ?? null,
        signatoryOrganisation: input.signatoryOrganisation ?? null,
        signatoryRole: input.signatoryRole ?? null,
        signedOn: input.signedOn ?? null,
        uploadedBy: actor.userId,
      },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'attachment.registered',
      entityType: 'attachment',
      entityId: id,
      projectId,
      newValue: { entityType: input.entityType, entityId: input.entityId, filename: input.filename, sizeBytes: input.sizeBytes },
      requestId: meta.requestId,
      metadata: meta.channel ? { channel: meta.channel } : null,
    });
    return inserted;
  });

  const url = await storage.createUploadUrl({ key: storageKey, contentType: row.mimeType, expiresInSeconds: env.UPLOAD_URL_TTL_SECONDS });
  return { created: true, attachment: publicAttachment(row), upload: uploadInstructions(row, url) };
}

/**
 * Step 2 of 2. Checks the bytes really arrived and match what was declared,
 * then marks the file usable. A mismatch deletes the object and rejects the record.
 */
export async function confirm(actor: AuthContext, projectId: string, id: string, meta: RequestMeta) {
  const row = await repo.findAttachment(projectId, id);
  if (!row) throw new NotFoundError('Attachment not found');
  if (row.uploadedBy !== actor.userId) throw new ForbiddenError('Only the uploader can confirm this file');
  if (row.status === 'uploaded') return withLinks(await processAttachmentImage(row));
  if (row.status === 'rejected') throw new ConflictError('This upload was rejected. Register the file again.');

  const storage = getStorage();
  const stat = await storage.statObject(row.storageKey);
  if (!stat) throw new ConflictError('The file has not been uploaded yet');

  const tooBig = stat.sizeBytes > (isVideo(row.mimeType) ? env.MAX_VIDEO_MB : env.MAX_UPLOAD_MB) * BYTES_PER_MB;
  if (tooBig || stat.sizeBytes !== row.sizeBytes) {
    await storage.deleteObject(row.storageKey);
    await withTransaction(async (tx) => {
      await repo.markStatus(row.id, 'pending', 'rejected', tx);
      await recordAudit(tx, {
        actorUserId: actor.userId,
        action: 'attachment.rejected',
        entityType: 'attachment',
        entityId: row.id,
        projectId,
        reason: tooBig ? 'File is larger than the allowed size' : 'Uploaded size does not match the declared size',
        newValue: { declaredBytes: row.sizeBytes, actualBytes: stat.sizeBytes },
        requestId: meta.requestId,
      });
    });
    throw new ConflictError('The uploaded file does not match what was declared. It was rejected.');
  }

  const updated = await withTransaction(async (tx) => {
    const marked = await repo.markStatus(row.id, 'pending', 'uploaded', tx);
    if (!marked) return (await repo.findAttachment(projectId, id, tx)) ?? row;
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'attachment.uploaded',
      entityType: 'attachment',
      entityId: row.id,
      projectId,
      newValue: { filename: row.originalFilename, sizeBytes: row.sizeBytes },
      requestId: meta.requestId,
      metadata: meta.channel ? { channel: meta.channel } : null,
    });
    return marked;
  });
  // The smaller sizes are made before answering, so the page that asks for the list straight afterwards already gets fast links.
  // This never fails the upload: a photo that cannot be processed keeps working at full size.
  return withLinks(await processAttachmentImage(updated));
}

// What each kind of person may still take back, by the instruction's status. A file is part of what was handed on once the next person acts.
const WORK_STATUSES = ['issued', 'acknowledged', 'in_progress', 'reopened', 'paused'];

async function stillRemovable(actor: AuthContext, projectId: string, row: repo.AttachmentRow, parent: repo.ParentInfo): Promise<boolean> {
  if (row.entityType === 'instruction') {
    const status = parent.status ?? '';
    if ((await can(actor.userId, 'instruction:respond', { projectId })) && WORK_STATUSES.includes(status)) return true;
    if ((await can(actor.userId, 'instruction:create', { projectId })) && ['draft', 'issued'].includes(status)) return true;
    if ((await can(actor.userId, 'instruction:verify_site', { projectId })) && ['issued', 'acknowledged', 'reopened', 'in_progress', 'submitted_for_verification'].includes(status)) return true;
    if ((await can(actor.userId, 'instruction:verify', { projectId })) && ['issued', 'acknowledged', 'reopened', 'in_progress', 'submitted_for_verification', 'site_verified'].includes(status)) return true;
    return false;
  }
  if (row.entityType === 'observation') return !parent.inspectionClosed;
  if (row.entityType === 'document_revision') return parent.isDraft;
  return true;
}

/**
 * Takes back a file. Only the person who attached it, and only while it has not been handed on (the parent's lock and the stage rules
 * above). A site visit's files follow the open inspection. The row is kept, hidden and audited.
 */
export async function remove(actor: AuthContext, projectId: string, id: string, meta: RequestMeta) {
  const row = await repo.findAttachment(projectId, id);
  if (!row) throw new NotFoundError('Attachment not found');
  if (row.uploadedBy !== actor.userId) throw new ForbiddenError('Only the person who attached this file can remove it');
  const parent = await requireVisibleParent(actor, projectId, row.entityType as AttachmentEntityType, row.entityId, 'document:upload');
  if (parent.lockedReason) throw new ConflictError(parent.lockedReason);
  if (row.entityType === 'site_visit') await assertSimOpen(projectId, row.entityId);
  if (!(await stillRemovable(actor, projectId, row, parent))) {
    throw new ConflictError('This file has already been handed on, so it can no longer be removed. Say what was wrong in a comment instead.');
  }
  await withTransaction(async (tx) => {
    if (!(await repo.softDelete(projectId, id, tx))) throw new NotFoundError('Attachment not found');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'attachment.removed',
      entityType: 'attachment',
      entityId: id,
      projectId,
      previousValue: { entityType: row.entityType, entityId: row.entityId, filename: row.originalFilename, status: row.status },
      requestId: meta.requestId,
    });
  });
  return { id };
}

/**
 * The Project Lead and the project manager take down any file of their project, whoever attached it and whether or not it was handed on.
 * The file is hidden everywhere at once and can be brought back for 30 days; after that its stored copy is erased.
 */
export async function takeDown(actor: AuthContext, projectId: string, id: string, input: TakeDownInput, meta: RequestMeta) {
  const row = await repo.findAttachment(projectId, id);
  if (!row) throw new NotFoundError('Attachment not found');
  await withTransaction(async (tx) => {
    if (!(await repo.softDelete(projectId, id, tx))) throw new NotFoundError('Attachment not found');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'attachment.removed',
      entityType: 'attachment',
      entityId: id,
      projectId,
      reason: input.reason,
      previousValue: { entityType: row.entityType, entityId: row.entityId, filename: row.originalFilename, status: row.status, uploadedBy: row.uploadedBy },
      requestId: meta.requestId,
    });
  });
  return { id };
}

/** The files taken down in the last 30 days, for the people who may bring them back. */
export async function listRemoved(projectId: string, now: Date = new Date()) {
  const since = new Date(now.getTime() - RESTORE_WINDOW_MS);
  const rows = await repo.listRemoved(projectId, since);
  return rows.map((r) => ({ ...r, restorableUntil: new Date((r.deletedAt as Date).getTime() + RESTORE_WINDOW_MS) }));
}

export async function restore(actor: AuthContext, projectId: string, id: string, meta: RequestMeta, now: Date = new Date()) {
  const since = new Date(now.getTime() - RESTORE_WINDOW_MS);
  const row = await repo.findRemoved(projectId, id, since);
  if (!row) throw new NotFoundError('This file is not among the recently removed, or its 30 days have passed');
  // The record it belonged to must still be there.
  if (!(await repo.findParent(projectId, row.entityType as AttachmentEntityType, row.entityId))) {
    throw new ConflictError('The record this file belonged to has been removed, so the file cannot come back on its own.');
  }
  await withTransaction(async (tx) => {
    if (!(await repo.restoreRemoved(projectId, id, tx))) throw new NotFoundError('Attachment not found');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'attachment.restored',
      entityType: 'attachment',
      entityId: id,
      projectId,
      newValue: { entityType: row.entityType, entityId: row.entityId, filename: row.originalFilename },
      requestId: meta.requestId,
    });
  });
  return { id };
}

/** Erases the stored copy (and the smaller sizes of a photo) of files removed more than 30 days ago. Returns how many were erased. */
export async function purgeExpired(now: Date = new Date(), batch = 100): Promise<number> {
  const rows = await repo.listPurgeable(new Date(now.getTime() - RESTORE_WINDOW_MS), batch);
  const storage = getStorage();
  let erased = 0;
  for (const row of rows) {
    await Promise.all([row.storageKey, variantKey(row.storageKey, 'thumb'), variantKey(row.storageKey, 'medium')].map((key) => storage.deleteObject(key)));
    await withTransaction(async (tx) => {
      await repo.markPurged(row.id, tx);
      await recordAudit(tx, {
        actorUserId: null,
        action: 'attachment.purged',
        entityType: 'attachment',
        entityId: row.id,
        projectId: row.projectId,
        previousValue: { filename: row.originalFilename, removedAt: row.deletedAt },
        requestId: null,
      });
    });
    erased += 1;
  }
  return erased;
}

/** Looks for expired removed files every hour, for as long as the API runs. Returns a function that stops it. */
export function startPurgeSweep(intervalMs = 3_600_000): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    purgeExpired()
      .catch((error: unknown) => logger.error({ err: error }, 'The purge of removed files failed'))
      .finally(() => {
        running = false;
      });
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

export async function listForEntity(actor: AuthContext, projectId: string, query: ListQuery) {
  await requireVisibleParent(actor, projectId, query.entityType, query.entityId, 'document:view');
  const rows = await repo.listForEntity(projectId, query.entityType, query.entityId, query.kind);
  return Promise.all(rows.map(withLinks));
}

export async function getDownloadUrl(actor: AuthContext, projectId: string, id: string) {
  const row = await repo.findAttachment(projectId, id);
  if (row?.status !== 'uploaded') throw new NotFoundError('Attachment not found');
  await requireVisibleParent(actor, projectId, row.entityType as AttachmentEntityType, row.entityId, 'document:view');
  const url = await getStorage().createDownloadUrl({
    key: row.storageKey,
    filename: row.originalFilename,
    expiresInSeconds: env.DOWNLOAD_URL_TTL_SECONDS,
  });
  return { url, filename: row.originalFilename, mimeType: row.mimeType, expiresInSeconds: env.DOWNLOAD_URL_TTL_SECONDS };
}

/**
 * The uploaded files of records the CALLER HAS ALREADY BEEN SHOWN (the SIM page lists only entries the viewer may see, and a
 * file follows its record's audience). Returned by record id. Not for arbitrary ids: use listForEntity, which checks the parent.
 */
export async function listForVisibleRecords(projectId: string, entityType: 'observation' | 'instruction' | 'suggestion', entityIds: string[]) {
  const rows = await repo.listUploadedForEntities(projectId, entityType, entityIds);
  const byRecord: Record<string, Awaited<ReturnType<typeof withLinks>>[]> = {};
  const linked = await Promise.all(rows.map(withLinks));
  linked.forEach((file, position) => (byRecord[rows[position]!.entityId] ??= []).push(file));
  return byRecord;
}

/**
 * The files of one instruction for a page opened from an email link: the caller has already worked out that this person may see the
 * instruction and its files. Each file carries a short-lived link to open it, so the page needs no sign-in to show them.
 */
export async function filesForLink(projectId: string, instructionId: string) {
  const rows = await repo.listForEntity(projectId, 'instruction', instructionId, 'evidence');
  const storage = getStorage();
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      filename: row.originalFilename,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      images: await imageLinks(row),
      downloadUrl: await storage.createDownloadUrl({ key: row.storageKey, filename: row.originalFilename, expiresInSeconds: env.DOWNLOAD_URL_TTL_SECONDS }),
    })),
  );
}

export const countUploadedBy = (projectId: string, entityType: 'instruction' | 'progress_report', entityId: string, userId: string): Promise<number> => repo.countUploadedBy(projectId, entityType, entityId, userId);

/**
 * Corrects a page of the paper manual after it was filed: its page number, and who signed it (as written on the page). Only the people
 * who file the manual may, and for a page on a visit only while the inspection is open. Never silent: the change is audited.
 */
export async function updatePage(actor: AuthContext, projectId: string, id: string, input: UpdatePageInput, meta: RequestMeta) {
  const current = await repo.findAttachment(projectId, id);
  if (!current) throw new NotFoundError('Attachment not found');
  if (current.kind !== 'sim_page') throw new ConflictError('Only a page of the paper manual has a page number and a signatory');
  if (!(await can(actor.userId, 'sim_page:upload', { projectId }))) throw new ForbiddenError();
  if (current.entityType === 'site_visit') await assertSimOpen(projectId, current.entityId);

  const changes: Record<string, string | number | null> = {};
  const previous: Record<string, unknown> = {};
  const note = (key: 'simPageNumber' | 'signatoryName' | 'signatoryOrganisation' | 'signatoryRole' | 'signedOn', value: string | number | null | undefined) => {
    if (value === undefined) return;
    const next = typeof value === 'string' && value.length === 0 ? null : value;
    if (next === current[key]) return;
    changes[key] = next;
    previous[key] = current[key];
  };
  note('simPageNumber', input.simPageNumber);
  note('signatoryName', input.signatoryName);
  note('signatoryOrganisation', input.signatoryOrganisation);
  note('signatoryRole', input.signatoryRole);
  note('signedOn', input.signedOn);
  if (Object.keys(changes).length === 0) return publicAttachment(current);

  return withTransaction(async (tx) => {
    const row = await repo.updateAttachmentDetails(projectId, id, changes, tx);
    if (!row) throw new NotFoundError('Attachment not found');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'attachment.page_updated',
      entityType: 'attachment',
      entityId: id,
      projectId,
      previousValue: previous,
      newValue: changes,
      requestId: meta.requestId,
    });
    return publicAttachment(row);
  });
}

/** For the list of inspections: how many pages of the paper manual each has, and which photo is its cover. */
export async function paperPageSummaries(projectId: string, visitIds: string[]) {
  const summaries = await repo.paperPageSummaries(projectId, visitIds);
  const result = new Map<string, { pages: number; coverAttachmentId: string | null; coverLinks: (ImageLinks & { width: number | null; height: number | null; placeholder: string | null }) | null }>();
  for (const [visitId, summary] of summaries) {
    const links = summary.cover ? await imageLinks(summary.cover) : null;
    result.set(visitId, {
      pages: summary.pages,
      coverAttachmentId: summary.coverAttachmentId,
      coverLinks: links && summary.cover ? { ...links, width: summary.cover.width, height: summary.cover.height, placeholder: summary.cover.placeholder } : null,
    });
  }
  return result;
}

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };

/**
 * A downloaded photo is named after where it belongs, not after whatever the phone called it: PRJ-0012_instruction_photo-2.jpg.
 * Other files keep their own name.
 */
async function downloadName(row: repo.AttachmentRow): Promise<string> {
  const extension = EXTENSIONS[row.mimeType];
  if (!extension) return row.originalFilename;
  const [reference, position] = await Promise.all([repo.projectReference(row.projectId), repo.positionInRecord(row)]);
  const where = row.entityType.replace(/_/g, '-');
  return `${reference ?? 'PCPC'}_${where}_photo-${position}.${extension}`;
}

/**
 * The file itself, sent through the API: the person never sees where it is stored, and the permission check is the same as for the
 * link. The caller pipes the stream to the response.
 */
export async function openFile(actor: AuthContext, projectId: string, id: string) {
  const row = await repo.findAttachment(projectId, id);
  if (row?.status !== 'uploaded') throw new NotFoundError('Attachment not found');
  await requireVisibleParent(actor, projectId, row.entityType as AttachmentEntityType, row.entityId, 'document:view');
  const object = await getStorage().openObject(row.storageKey);
  if (!object) throw new NotFoundError('Attachment not found');
  return { stream: object.stream, sizeBytes: object.sizeBytes, mimeType: row.mimeType, filename: await downloadName(row) };
}

// ---- the Docs folders ---------------------------------------------------------------------------------------------------------------

async function folderScope(actor: AuthContext, projectId: string): Promise<repo.FolderScope> {
  const [documents, suggestions, progress, ownReportsOnly] = await Promise.all([
    getVisibleVisibilities(actor.userId, 'document:view', projectId),
    getVisibleVisibilities(actor.userId, 'suggestion:view', projectId),
    getVisibleVisibilities(actor.userId, 'progress:view', projectId),
    // Whoever writes reports (the contractor, the clerk of works) sees only their own reports' files.
    can(actor.userId, 'progress:submit', { projectId }),
  ]);
  return { viewerId: actor.userId, documents, suggestions, progress, ownReportsOnly };
}

/** The folders and how many files each holds for this person. A file counts only if its record may be seen by them. */
export async function listFolders(actor: AuthContext, projectId: string) {
  const counts = await repo.countFolders(projectId, await folderScope(actor, projectId));
  return repo.FILE_FOLDERS.map((key) => ({ key, count: counts[key] }));
}

/** The files of one folder, newest first, each with the record it belongs to and links to its sizes. */
export async function listFolderFiles(actor: AuthContext, projectId: string, query: FilesQuery) {
  const { rows, total } = await repo.listFolder(
    projectId,
    await folderScope(actor, projectId),
    query.folder,
    { recordId: query.recordId, visitId: query.visitId, from: query.from, to: query.to },
    { limit: query.limit, offset: query.offset },
  );
  const items = await Promise.all(rows.map(async (row) => ({ ...(await withLinks(row.attachment)), record: row.record })));
  return { items, total };
}

/**
 * Photos for a printed page, by attachment id, for ones the caller has already been shown (so the viewer may see them). A photo that cannot be
 * prepared is simply missing from the result. They are made one after another: a long book must not use up the server's memory.
 */
const PDF_PHOTO_PARALLEL = 8;

export async function photosForPdf(projectId: string, ids: string[]): Promise<Map<string, PdfImage>> {
  // Photos come from storage one round trip each, so several are fetched at once: one at a time made a book take minutes.
  const prepared = await mapLimit(ids, PDF_PHOTO_PARALLEL, async (id) => {
    const row = await repo.findAttachment(projectId, id);
    return row ? await imageForPdf(row) : null;
  });
  const photos = new Map<string, PdfImage>();
  ids.forEach((id, index) => {
    const image = prepared[index];
    if (image) photos.set(id, image);
  });
  return photos;
}
