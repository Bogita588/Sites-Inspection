import type { PermissionKey } from '../../database/seeds/config/permissions.catalog.js';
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
import { nextReference } from '../reference-counters/index.js';
import * as repo from './site-visits.repository.js';
import type { CancelInput, CompleteInput, CreateSiteVisitInput, DecisionInput, ListQuery } from './site-visits.validation.js';
import { SITE_VISIT_WORKFLOW } from './site-visits.workflow.js';

export interface RequestMeta {
  requestId: string;
}

// For an emergency visit these permissions are interchangeable with their emergency form.
const EMERGENCY_ALTERNATIVE: Partial<Record<PermissionKey, PermissionKey>> = {
  'site_visit:approve': 'site_visit:approve_emergency',
  'site_visit:request': 'site_visit:request_emergency',
};

async function getOrThrow(projectId: string, id: string) {
  const visit = await repo.findSiteVisit(projectId, id);
  if (!visit) throw new NotFoundError('Site visit not found');
  return visit;
}

export async function requestVisit(actor: AuthContext, projectId: string, input: CreateSiteVisitInput, meta: RequestMeta) {
  // Anyone on the project may request an emergency visit; ordinary requests follow the role's normal permission.
  const required = input.visitType === 'emergency' ? 'site_visit:request_emergency' : 'site_visit:request';
  if (!(await can(actor.userId, required, { projectId }))) throw new ForbiddenError();

  return withTransaction(async (tx) => {
    const reference = await nextReference(tx, projectId, 'site_visit');
    const visit = await repo.insertSiteVisit(
      {
        projectId,
        reference,
        visitType: input.visitType,
        purpose: input.purpose,
        locationText: input.locationText ?? null,
        constructionStage: input.constructionStage ?? null,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
        emergencyReason: input.emergencyReason ?? null,
        requestedBy: actor.userId,
      },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'site_visit.requested',
      entityType: 'site_visit',
      entityId: visit.id,
      projectId,
      newValue: { reference, status: visit.status, visitType: visit.visitType, ...(input.emergencyReason ? { emergencyReason: input.emergencyReason } : {}) },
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

/** One place that applies a workflow move: checks the rule, the permission, then does a compare-and-set. */
async function applyTransition(
  actor: AuthContext,
  projectId: string,
  id: string,
  to: SiteVisitStatus,
  meta: RequestMeta,
  options: {
    reason?: string | undefined;
    changes?: Parameters<typeof repo.transitionSiteVisit>[4];
    afterMove?: (tx: Tx) => Promise<void>;
    action: string;
  },
) {
  const current = await getOrThrow(projectId, id);
  const from = current.status as SiteVisitStatus;
  const permission = requiredPermission(SITE_VISIT_WORKFLOW, from, to);
  if (!permission) throw new ConflictError(`A site visit cannot move from ${from} to ${to}`);
  // An emergency visit may ALSO be decided by the project's PM; an ordinary visit may not.
  const accepted = current.visitType === 'emergency' && EMERGENCY_ALTERNATIVE[permission] ? [permission, EMERGENCY_ALTERNATIVE[permission]] : [permission];
  const allowed = (await Promise.all(accepted.map((candidate) => can(actor.userId, candidate!, { projectId })))).some(Boolean);
  if (!allowed) throw new ForbiddenError();

  return withTransaction(async (tx) => {
    const updated = await repo.transitionSiteVisit(projectId, id, from, to, options.changes ?? {}, tx);
    if (!updated) throw new ConflictError('The site visit was changed by someone else. Reload and try again.');
    if (options.afterMove) await options.afterMove(tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: options.action,
      entityType: 'site_visit',
      entityId: id,
      projectId,
      previousValue: { status: from },
      newValue: { status: to },
      reason: options.reason ?? null,
      requestId: meta.requestId,
    });
    return publicRecord(updated);
  });
}

export async function decide(actor: AuthContext, projectId: string, id: string, input: DecisionInput, meta: RequestMeta) {
  const approving = input.decision === 'approve';
  if (approving) {
    const members = await repo.findActiveMemberIds(projectId, input.attendeeUserIds);
    const outsiders = input.attendeeUserIds.filter((userId) => !members.has(userId));
    if (outsiders.length > 0) throw new ValidationError('Every attendee must be an active member of the project', outsiders);
  }
  return applyTransition(actor, projectId, id, approving ? 'approved' : 'rejected', meta, {
    reason: input.reason,
    action: approving ? 'site_visit.approved' : 'site_visit.rejected',
    changes: {
      decidedBy: actor.userId,
      decidedAt: new Date(),
      decisionReason: input.reason ?? null,
      ...(input.scheduledAt ? { scheduledAt: new Date(input.scheduledAt) } : {}),
    },
    afterMove: approving ? (tx) => repo.insertAttendees(id, input.attendeeUserIds, tx) : undefined,
  });
}

export async function complete(actor: AuthContext, projectId: string, id: string, input: CompleteInput, meta: RequestMeta) {
  const members = await repo.findActiveMemberIds(projectId, input.attendedUserIds);
  const outsiders = input.attendedUserIds.filter((userId) => !members.has(userId));
  if (outsiders.length > 0) throw new ValidationError('Every attendee must be an active member of the project', outsiders);

  return applyTransition(actor, projectId, id, 'completed', meta, {
    action: 'site_visit.completed',
    changes: { completedAt: new Date() },
    afterMove: (tx) => repo.recordAttendance(id, input.attendedUserIds, tx),
  });
}

export function cancel(actor: AuthContext, projectId: string, id: string, input: CancelInput, meta: RequestMeta) {
  return applyTransition(actor, projectId, id, 'cancelled', meta, { reason: input.reason, action: 'site_visit.cancelled' });
}

// ---------------------------------------------------------------------------------------------------------------------
// The SIM page of a visit. A visit IS its SIM page: it is written on while the visit is open, and it locks when the
// visit is completed. Who may write is decided here, in one place, for the SIM feature and for visit-level files.
// ---------------------------------------------------------------------------------------------------------------------

const CLOSED_PAGE_MESSAGE: Record<string, string> = {
  requested: 'This visit is waiting for the project manager to open it.',
  rejected: 'This visit was not approved, so it has no SIM page to write on.',
  cancelled: 'This visit was cancelled, so it has no SIM page to write on.',
  completed: 'This visit is completed, so its SIM page is locked.',
};
const NOT_CHOSEN_MESSAGE = 'Only the people chosen for this visit, and the project manager, can write on its SIM page.';

export interface SimAccess {
  visit: Awaited<ReturnType<typeof getVisit>>;
  canWrite: boolean;
  /** Why the page cannot be written on right now; null when it can. */
  lockedReason: string | null;
  /** 'closed' = the visit is not open (a state); 'not_chosen' = the visit is open but this person is not on it. */
  lockedKind: 'closed' | 'not_chosen' | null;
}

export async function getSimAccess(actor: AuthContext, projectId: string, visitId: string): Promise<SimAccess> {
  const visit = await getVisit(projectId, visitId);
  if (visit.status !== 'approved') {
    return { visit, canWrite: false, lockedReason: CLOSED_PAGE_MESSAGE[visit.status] ?? 'This SIM page is closed.', lockedKind: 'closed' };
  }
  const chosen = visit.attendees.some((attendee) => attendee.userId === actor.userId && attendee.attendance !== 'absent');
  if (chosen || (await can(actor.userId, 'sim_page:manage', { projectId }))) {
    return { visit, canWrite: true, lockedReason: null, lockedKind: null };
  }
  return { visit, canWrite: false, lockedReason: NOT_CHOSEN_MESSAGE, lockedKind: 'not_chosen' };
}

/** Throws unless the actor may write on this visit's SIM page right now. */
export async function assertSimWriter(actor: AuthContext, projectId: string, visitId: string): Promise<void> {
  const access = await getSimAccess(actor, projectId, visitId);
  if (access.canWrite) return;
  const message = access.lockedReason ?? 'This SIM page cannot be written on.';
  throw access.lockedKind === 'closed' ? new ConflictError(message) : new ForbiddenError(message);
}
