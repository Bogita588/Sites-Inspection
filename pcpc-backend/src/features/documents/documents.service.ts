import { withTransaction } from '../../database/transaction.js';
import type { RevisionStatus, Visibility } from '../../shared/constants/database.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { isUniqueViolation } from '../../shared/utils/db-errors.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { requiredPermission } from '../../shared/workflow/state-machine.js';
import { recordAudit } from '../audit-logs/index.js';
import { can, getVisibleVisibilities } from '../authorization/index.js';
import { nextReference } from '../reference-counters/index.js';
import * as repo from './documents.repository.js';
import type { AddRevisionInput, CreateDocumentInput, DecisionInput, ListQuery } from './documents.validation.js';
import { REVISION_WORKFLOW } from './documents.workflow.js';

export interface RequestMeta {
  requestId: string;
}

const summary = (revision: repo.RevisionRow | undefined) =>
  revision
    ? {
        id: revision.id,
        revisionNumber: revision.revisionNumber,
        revisionLabel: revision.revisionLabel,
        status: revision.status,
        approvedAt: revision.decidedAt,
      }
    : null;

/** A viewer sees every revision only if they can see internal records; others see approved history and their own uploads. */
function revisionVisible(revision: repo.RevisionRow, viewer: AuthContext, sawInternal: boolean): boolean {
  return sawInternal || revision.status === 'approved' || revision.status === 'superseded' || revision.createdBy === viewer.userId;
}

async function getVisibleOrThrow(actor: AuthContext, projectId: string, id: string) {
  const document = await repo.findDocument(projectId, id);
  if (!document) throw new NotFoundError('Document not found');
  const visibilities = await getVisibleVisibilities(actor.userId, 'document:view', projectId);
  if (!visibilities.includes(document.visibility as Visibility)) throw new NotFoundError('Document not found');
  const sawInternal = visibilities.includes('internal');
  const revisions = (await repo.listRevisions(id)).filter((revision) => revisionVisible(revision, actor, sawInternal));
  if (revisions.length === 0) throw new NotFoundError('Document not found');
  return { document, revisions, sawInternal };
}

export async function createDocument(actor: AuthContext, projectId: string, input: CreateDocumentInput, meta: RequestMeta) {
  const discipline = input.disciplineKey ? await repo.findDisciplineByKey(input.disciplineKey) : null;
  if (input.disciplineKey && !discipline) throw new ValidationError(`Unknown discipline "${input.disciplineKey}"`);

  return withTransaction(async (tx) => {
    const reference = await nextReference(tx, projectId, 'document');
    const document = await repo.insertDocument(
      {
        projectId,
        reference,
        category: input.category,
        title: input.title,
        disciplineId: discipline?.id ?? null,
        visibility: input.visibility,
        createdBy: actor.userId,
      },
      tx,
    );
    const number = await repo.nextRevisionNumber(document.id, tx);
    const revision = await repo.insertRevision(
      { documentId: document.id, projectId, revisionNumber: number, revisionLabel: input.revisionLabel ?? null, createdBy: actor.userId },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'document.created',
      entityType: 'document',
      entityId: document.id,
      projectId,
      newValue: { reference, category: input.category, revisionNumber: number },
      requestId: meta.requestId,
    });
    return { ...publicRecord(document), lastRevisionNumber: number, currentRevision: null, revisions: [revision] };
  });
}

export async function addRevision(actor: AuthContext, projectId: string, id: string, input: AddRevisionInput, meta: RequestMeta) {
  const { document } = await getVisibleOrThrow(actor, projectId, id);
  return withTransaction(async (tx) => {
    const number = await repo.nextRevisionNumber(document.id, tx);
    const revision = await repo.insertRevision(
      { documentId: document.id, projectId, revisionNumber: number, revisionLabel: input.revisionLabel ?? null, createdBy: actor.userId },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'document.revision_added',
      entityType: 'document',
      entityId: document.id,
      projectId,
      newValue: { revisionNumber: number, revisionLabel: input.revisionLabel ?? null },
      requestId: meta.requestId,
    });
    return revision;
  });
}

export async function listDocuments(actor: AuthContext, projectId: string, query: ListQuery) {
  const visibilities = await getVisibleVisibilities(actor.userId, 'document:view', projectId);
  const rows = await repo.listDocuments(
    projectId,
    { visibilities, includeUnapproved: visibilities.includes('internal'), viewerId: actor.userId },
    { category: query.category },
    { limit: query.limit, offset: query.offset },
  );
  const current = new Map((await repo.listCurrentRevisions(rows.map((row) => row.id))).map((revision) => [revision.documentId, revision]));
  return rows.map((row) => ({ ...publicRecord(row), currentRevision: summary(current.get(row.id)) }));
}

export async function getDocument(actor: AuthContext, projectId: string, id: string) {
  const { document, revisions } = await getVisibleOrThrow(actor, projectId, id);
  return {
    ...publicRecord(document),
    currentRevision: summary(revisions.find((revision) => revision.isCurrent)),
    revisions,
  };
}

/**
 * Approving makes a revision the current one and supersedes the previous current revision.
 * Superseded revisions stay readable as history; nothing is ever overwritten.
 */
export async function decide(actor: AuthContext, projectId: string, documentId: string, revisionId: string, input: DecisionInput, meta: RequestMeta) {
  const { document } = await getVisibleOrThrow(actor, projectId, documentId);
  const revision = await repo.findRevision(documentId, revisionId);
  if (!revision) throw new NotFoundError('Revision not found');
  if (revision.status !== 'for_review') throw new ConflictError('This revision has already been decided.');

  const to: RevisionStatus = input.decision === 'approve' ? 'approved' : 'rejected';
  const permission = requiredPermission(REVISION_WORKFLOW, 'for_review', to);
  if (!permission) throw new ConflictError('This revision is not in a state where that can be done.');
  if (!(await can(actor.userId, permission, { projectId, visibility: document.visibility as Visibility }))) throw new ForbiddenError();
  if (to === 'approved' && (await repo.countUploadedFiles(projectId, revisionId)) === 0) {
    throw new ConflictError('Upload the file for this revision before approving it');
  }

  try {
    return await withTransaction(async (tx) => {
      if (to === 'approved') await repo.supersedeCurrent(documentId, tx);
      const decided = await repo.decideRevision(revisionId, { status: to, decidedBy: actor.userId, comment: input.comment ?? null }, tx);
      if (!decided) throw new ConflictError('The revision was decided by someone else. Reload and try again.');
      await recordAudit(tx, {
        actorUserId: actor.userId,
        action: `document.revision_${to}`,
        entityType: 'document',
        entityId: documentId,
        projectId,
        previousValue: { revisionNumber: revision.revisionNumber, status: 'for_review' },
        newValue: { revisionNumber: revision.revisionNumber, status: to },
        reason: input.comment ?? null,
        requestId: meta.requestId,
      });
      return decided;
    });
  } catch (error) {
    // Two different revisions approved at the same moment: the database allows only one current.
    if (isUniqueViolation(error)) throw new ConflictError('Another revision was approved at the same time. Reload and try again.');
    throw error;
  }
}
