import { withTransaction, type Tx } from '../../database/transaction.js';
import type { SiteVisitStatus } from '../../shared/constants/database.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { requiredPermission } from '../../shared/workflow/state-machine.js';
import { recordAudit } from '../audit-logs/index.js';
import { can } from '../authorization/index.js';
import { findContractorRep, recorderName } from '../instruction-records/index.js';
import { nextReference } from '../reference-counters/index.js';
import { acknowledgeVisitSet, settleVisitInstructions, visitAwaitingAcknowledgement, type VisitAcknowledgement } from '../site-instructions/index.js';
import * as repo from './site-visits.repository.js';
import type { AcknowledgeSetInput, CloseInput, ListQuery, OpenPageInput, UpdatePageInput } from './site-visits.validation.js';
import { SITE_VISIT_WORKFLOW } from './site-visits.workflow.js';

export interface RequestMeta {
  requestId: string;
}

async function getOrThrow(projectId: string, id: string) {
  const visit = await repo.findSiteVisit(projectId, id);
  if (!visit) throw new NotFoundError('Inspection not found');
  return visit;
}

/** Opens an inspection's SIM page. Nobody approves it: anyone on the project except the client may open one. */
export async function openPage(actor: AuthContext, projectId: string, input: OpenPageInput, meta: RequestMeta) {
  if (!(await can(actor.userId, 'sim_page:open', { projectId }))) throw new ForbiddenError();

  return withTransaction(async (tx) => {
    const reference = await nextReference(tx, projectId, 'site_visit');
    const visit = await repo.insertSiteVisit(
      {
        projectId,
        reference,
        visitType: input.visitType,
        status: 'open',
        purpose: input.purpose,
        locationText: input.locationText ?? null,
        constructionStage: input.constructionStage ?? null,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
        emergencyReason: input.emergencyReason ?? null,
        reportKinds: [...new Set(input.reportKinds ?? [])],
        // The column keeps its old name: it now holds whoever opened the inspection.
        requestedBy: actor.userId,
      },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'site_visit.opened',
      entityType: 'site_visit',
      entityId: visit.id,
      projectId,
      newValue: { reference, status: visit.status, visitType: visit.visitType },
      requestId: meta.requestId,
    });
    return publicRecord(visit);
  });
}

export async function listVisits(projectId: string, query: ListQuery) {
  const rows = await repo.listSiteVisits(projectId, { status: query.status }, { limit: query.limit, offset: query.offset });
  const attendees = await repo.listAttendeesForVisits(rows.map((row) => row.id));
  return rows.map((row) => ({
    ...publicRecord(row),
    attendees: attendees
      .filter((attendee) => attendee.siteVisitId === row.id)
      .map(({ userId, attendance }) => ({ userId, attendance })),
  }));
}

export async function getVisit(projectId: string, id: string) {
  const visit = await getOrThrow(projectId, id);
  return { ...publicRecord(visit), attendees: await repo.listAttendees(id) };
}

/** Turns what PLENG wrote down about the contractor's acknowledgement into the contractor representative who acts. */
async function resolveAcknowledgement(recorder: AuthContext, projectId: string, input: NonNullable<CloseInput['acknowledgement']>): Promise<VisitAcknowledgement> {
  const rep = await findContractorRep(projectId, input.contactUserId);
  if (!rep) throw new ConflictError('That person is not an active contractor representative on this project.');
  if (input.happenedAt.getTime() > Date.now() + 5 * 60_000) throw new ValidationError('The time cannot be in the future.');
  return {
    rep: { userId: rep.userId, organisationId: rep.organisationId, email: rep.email, fullName: rep.fullName },
    recordedBy: recorder.userId,
    recordedByName: await recorderName(recorder.userId),
    method: input.method,
    happenedAt: input.happenedAt,
  };
}

/**
 * Closes the page. The project manager records who was present and settles the inspection's drafts: each is issued or discarded,
 * together, and when the contractor acknowledged the set at the closing meeting that is recorded too. From then on the page is
 * locked (its records can still be corrected, but never without saying why). All of it commits together, or none of it does.
 */
export async function closePage(actor: AuthContext, projectId: string, id: string, input: CloseInput, meta: RequestMeta) {
  const current = await getOrThrow(projectId, id);
  const permission = requiredPermission(SITE_VISIT_WORKFLOW, current.status as SiteVisitStatus, 'closed');
  if (!permission) throw new ConflictError('This inspection is already closed');
  if (!(await can(actor.userId, permission, { projectId }))) throw new ForbiddenError();
  if (input.issueInstructionIds.length > 0 && !(await can(actor.userId, 'instruction:issue', { projectId }))) throw new ForbiddenError('You may not issue instructions');

  const members = await repo.findActiveMemberIds(projectId, input.attendedUserIds);
  const outsiders = input.attendedUserIds.filter((userId) => !members.has(userId));
  if (outsiders.length > 0) throw new ValidationError('Everyone recorded as present must be an active member of the project', outsiders);
  const acknowledgement = input.acknowledgement ? await resolveAcknowledgement(actor, projectId, input.acknowledgement) : undefined;

  return withTransaction(async (tx: Tx) => {
    const now = new Date();
    // decided_by / decided_at keep their old names: they now say who closed the page, and when.
    const updated = await repo.transitionSiteVisit(projectId, id, current.status as SiteVisitStatus, 'closed', { completedAt: now, decidedBy: actor.userId, decidedAt: now }, tx);
    if (!updated) throw new ConflictError('The inspection was changed by someone else. Reload and try again.');
    await repo.recordAttendance(id, input.attendedUserIds, tx);
    const settled = await settleVisitInstructions(actor, projectId, id, { issueIds: input.issueInstructionIds, discardIds: input.discardInstructionIds, acknowledgement }, meta, tx);
    const row = acknowledgement && settled.acknowledged > 0 ? ((await repo.recordAcknowledgement(projectId, id, acknowledgement, tx)) ?? updated) : updated;
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'site_visit.closed',
      entityType: 'site_visit',
      entityId: id,
      projectId,
      previousValue: { status: current.status },
      newValue: { status: 'closed', present: input.attendedUserIds.length, ...settled },
      requestId: meta.requestId,
    });
    return publicRecord(row);
  });
}

/**
 * Acknowledges every issued instruction of an inspection that is still waiting, in one step. The contractor does it as themselves;
 * PLENG (who may issue instructions) can write it down for them, naming who, how and when.
 */
export async function acknowledgeSet(actor: AuthContext, projectId: string, id: string, input: AcknowledgeSetInput, meta: RequestMeta) {
  const visit = await getOrThrow(projectId, id);
  const waiting = await visitAwaitingAcknowledgement(projectId, id);
  if (waiting.length === 0) throw new ConflictError('No instruction from this inspection is waiting to be acknowledged');

  let acknowledgement: VisitAcknowledgement;
  if (await can(actor.userId, 'instruction:acknowledge', { projectId })) {
    acknowledgement = { rep: actor, recordedBy: actor.userId, recordedByName: '', method: 'in_app', happenedAt: new Date() };
  } else if (await can(actor.userId, 'instruction:issue', { projectId })) {
    if (!input.acknowledgement) throw new ValidationError('Say which contractor representative acknowledged, how, and when');
    acknowledgement = await resolveAcknowledgement(actor, projectId, input.acknowledgement);
  } else {
    throw new ForbiddenError();
  }

  return withTransaction(async (tx: Tx) => {
    const done = await acknowledgeVisitSet(projectId, id, acknowledgement, meta, tx);
    const row = await repo.recordAcknowledgement(projectId, id, acknowledgement, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'site_visit.set_acknowledged',
      entityType: 'site_visit',
      entityId: id,
      projectId,
      newValue: { acknowledged: done, by: acknowledgement.rep.userId, method: acknowledgement.method },
      requestId: meta.requestId,
    });
    return { visit: publicRecord(row ?? visit), acknowledged: done };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The SIM page of an inspection. An inspection IS its SIM page: it is written on while it is open, and it locks when the
// project manager closes it. Who may write is decided here, in one place, for the SIM feature and for the page's own files.
// ---------------------------------------------------------------------------------------------------------------------

const CLOSED_MESSAGE = 'This inspection is closed, so its Site Instruction Manual page is locked.';
const READ_ONLY_MESSAGE = 'Your role can read this Site Instruction Manual page but not write on it.';

export interface SimAccess {
  visit: Awaited<ReturnType<typeof getVisit>>;
  canWrite: boolean;
  /** Whether this person may close the page right now (the project manager, while it is open). */
  canClose: boolean;
  /** Whether this person may file or correct pages of the paper manual right now (the people who file it, while the page is open). */
  canFilePages: boolean;
  /** Why the page cannot be written on right now; null when it can. */
  lockedReason: string | null;
  /** 'closed' = the inspection is closed (a state); 'read_only' = it is open but this role cannot write; null = writable. */
  lockedKind: 'closed' | 'read_only' | null;
}

export async function getSimAccess(actor: AuthContext, projectId: string, visitId: string): Promise<SimAccess> {
  const visit = await getVisit(projectId, visitId);
  if (visit.status !== 'open') return { visit, canWrite: false, canClose: false, canFilePages: false, lockedReason: CLOSED_MESSAGE, lockedKind: 'closed' };
  const [writer, closer, filer] = await Promise.all([
    can(actor.userId, 'observation:create', { projectId }),
    can(actor.userId, 'sim_page:close', { projectId }),
    can(actor.userId, 'sim_page:upload', { projectId }),
  ]);
  if (writer) return { visit, canWrite: true, canClose: closer, canFilePages: filer, lockedReason: null, lockedKind: null };
  return { visit, canWrite: false, canClose: closer, canFilePages: filer, lockedReason: READ_ONLY_MESSAGE, lockedKind: 'read_only' };
}

/** Throws unless the actor may write on this inspection's SIM page right now. */
export async function assertSimWriter(actor: AuthContext, projectId: string, visitId: string): Promise<void> {
  const access = await getSimAccess(actor, projectId, visitId);
  if (access.canWrite) return;
  const message = access.lockedReason ?? 'This Site Instruction Manual page cannot be written on.';
  throw access.lockedKind === 'closed' ? new ConflictError(message) : new ForbiddenError(message);
}

/** Throws unless this inspection's page is still open. Closing locks it for everyone: the paper manual can no longer be filed or corrected. */
export async function assertSimOpen(projectId: string, visitId: string): Promise<void> {
  const visit = await getVisit(projectId, visitId);
  if (visit.status !== 'open') throw new ConflictError(CLOSED_MESSAGE);
}

/** Ticks or unticks what this page is: a site report, site instructions, a site incident. For those who write on the page, while it is open. */
export async function updatePage(actor: AuthContext, projectId: string, id: string, input: UpdatePageInput, meta: RequestMeta) {
  await assertSimWriter(actor, projectId, id);
  const current = await getVisit(projectId, id);
  const next = [...new Set(input.reportKinds)];
  if (next.length === current.reportKinds.length && next.every((kind) => current.reportKinds.includes(kind))) return current;
  return withTransaction(async (tx) => {
    const row = await repo.updateReportKinds(projectId, id, next, tx);
    if (!row) throw new NotFoundError('Site visit not found');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'site_visit.report_kinds_changed',
      entityType: 'site_visit',
      entityId: id,
      projectId,
      previousValue: { reportKinds: current.reportKinds },
      newValue: { reportKinds: row.reportKinds },
      requestId: meta.requestId,
    });
    return publicRecord(row);
  });
}
