import { withTransaction } from '../../database/transaction.js';
import type { ProgressReportStatus, ReportRequestRole } from '../../shared/constants/database.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { requiredPermission } from '../../shared/workflow/state-machine.js';
import { recordAudit } from '../audit-logs/index.js';
import { can, getAccessSummary, getVisibleVisibilities } from '../authorization/index.js';
import { projectHasClerkOfWorks } from '../projects/index.js';
import { nextReference } from '../reference-counters/index.js';
import { addDays, plannedPercent, samePercent } from './progress.calc.js';
import * as repo from './progress.repository.js';
import type {
  CreateExtensionInput,
  CreateReportInput,
  CreateRequestInput,
  DecideExtensionInput,
  ExtensionListQuery,
  RecommendationInput,
  ReportListQuery,
  RequestListQuery,
  SignOffInput,
  SkipRequestInput,
  UpdateReportInput,
} from './progress.validation.js';
import { EDITABLE_STATUSES, PROGRESS_WORKFLOW } from './progress.workflow.js';

export interface RequestMeta {
  requestId: string;
}

// ---------------------------------------------------------------------------------------------------------------------
// helpers

const dec = (n: number): string => n.toFixed(2);
const num = (value: string | null): number | null => (value === null ? null : Number(value));
const today = (): string => new Date().toISOString().slice(0, 10);

/** A report as the API shows it: percentages as numbers rather than the text the database keeps. */
function presentReport(row: repo.ReportRow) {
  const { reportedPercent, verifiedPercent, ...rest } = publicRecord(row);
  return { ...rest, reportedPercent: num(reportedPercent), verifiedPercent: num(verifiedPercent) };
}

async function scopeFor(actor: AuthContext, projectId: string): Promise<repo.Scope> {
  // Whoever writes reports (the contractor, the clerk of works) sees only their own. Everyone else follows the audience of each report.
  const [visibilities, ownOnly] = await Promise.all([getVisibleVisibilities(actor.userId, 'progress:view', projectId), can(actor.userId, 'progress:submit', { projectId })]);
  return { visibilities, viewerId: actor.userId, ownOnly };
}

async function loadVisible(actor: AuthContext, projectId: string, reportId: string): Promise<repo.ReportRow> {
  const row = await repo.findVisibleReport(projectId, reportId, await scopeFor(actor, projectId));
  if (!row) throw new NotFoundError('Report not found');
  return row;
}

async function loadOwn(actor: AuthContext, projectId: string, reportId: string): Promise<repo.ReportRow> {
  const row = await loadVisible(actor, projectId, reportId);
  if (row.createdBy !== actor.userId) throw new ForbiddenError('Only the person who wrote this report can change it');
  return row;
}

const WORDS: Record<ProgressReportStatus, string> = { draft: 'a draft', submitted: 'submitted', returned: 'returned to its author', signed_off: 'signed off' };

/** The workflow decides whether a report may move, and which permission the move needs. */
async function assertMove(actor: AuthContext, projectId: string, from: ProgressReportStatus, to: ProgressReportStatus): Promise<void> {
  const permission = requiredPermission(PROGRESS_WORKFLOW, from, to);
  if (!permission) {
    const reason = to === 'submitted' ? `This report is ${WORDS[from]}, so it cannot be sent` : `This report is ${WORDS[from]}, so the project manager cannot ${to === 'signed_off' ? 'sign it off' : 'return it'} now`;
    throw new ConflictError(reason);
  }
  if (!(await can(actor.userId, permission, { projectId }))) throw new ForbiddenError();
}

const stale = (): ConflictError => new ConflictError('This was changed by someone else. Reload it and try again.');

// ---------------------------------------------------------------------------------------------------------------------
// field reports

export async function createReport(actor: AuthContext, projectId: string, input: CreateReportInput, meta: RequestMeta) {
  const access = await getAccessSummary(actor.userId);
  const membership = access.memberships.find((m) => m.projectId === projectId);
  const authorRole = membership?.organisationRole ?? 'consultant';
  // Until the project manager publishes it, a contractor's report is for the contractor and PLENG; anyone else's is PLENG's own.
  const visibility = authorRole === 'contractor' ? 'contractor' : 'internal';
  // A report written for a request must answer one that is still open, addressed to this person's role, with no report under way yet.
  if (input.requestId) {
    const request = await repo.findRequest(projectId, input.requestId);
    if (!request) throw new ValidationError('That report request was not found');
    if (request.status !== 'open') throw new ConflictError('That report request is no longer open');
    if (request.requestedFromRole !== membership?.role) throw new ForbiddenError('That report was requested from someone else');
    if (await repo.requestHasReport(request.id)) throw new ConflictError('A report has already been started for this request. Open it from the list.');
  }
  return withTransaction(async (tx) => {
    const reference = await nextReference(tx, projectId, 'progress_report');
    const row = await repo.insertReport(
      {
        projectId,
        reference,
        requestId: input.requestId ?? null,
        authorOrganisationRole: authorRole,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        narrative: input.narrative,
        reportedPercent: input.reportedPercent === undefined ? null : dec(input.reportedPercent),
        workItems: input.workItems,
        delaysConstraints: input.delaysConstraints ?? null,
        status: 'draft',
        visibility,
        createdBy: actor.userId,
      },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'progress_report.created',
      entityType: 'progress_report',
      entityId: row.id,
      projectId,
      newValue: { reference, periodStart: row.periodStart, periodEnd: row.periodEnd, requestId: row.requestId },
      requestId: meta.requestId,
    });
    return presentReport(row);
  });
}

export async function listReports(actor: AuthContext, projectId: string, query: ReportListQuery) {
  const rows = await repo.listReports(projectId, await scopeFor(actor, projectId), { status: query.status }, { limit: query.limit, offset: query.offset });
  return rows.map(presentReport);
}

/** One report, what its viewer may do with it, and (for PLENG only) the recommendations made on it. */
export async function getReport(actor: AuthContext, projectId: string, reportId: string) {
  const row = await loadVisible(actor, projectId, reportId);
  const [canSubmit, canReview, canVerify] = await Promise.all([
    can(actor.userId, 'progress:submit', { projectId }),
    can(actor.userId, 'progress:review', { projectId }),
    can(actor.userId, 'progress:verify', { projectId }),
  ]);
  const isAuthor = row.createdBy === actor.userId;
  const actions: string[] = [];
  if (isAuthor && canSubmit && EDITABLE_STATUSES.includes(row.status as ProgressReportStatus)) actions.push('edit', 'submit');
  // Whoever decides does not also recommend: the project manager signs off or returns, and consultants advise.
  if (row.status === 'submitted' && canReview && !canVerify && !isAuthor) actions.push('recommend');
  if (row.status === 'submitted' && canVerify) actions.push('sign_off', 'return');
  // What consultants advised is for PLENG. The contractor and the client never see it.
  const recommendations = canReview || canVerify ? (await repo.listRecommendations(reportId)).map(publicRecord) : [];
  return { ...presentReport(row), recommendations, actions };
}

export async function updateReport(actor: AuthContext, projectId: string, reportId: string, input: UpdateReportInput, meta: RequestMeta) {
  const row = await loadOwn(actor, projectId, reportId);
  if (!EDITABLE_STATUSES.includes(row.status as ProgressReportStatus)) {
    throw new ConflictError(`This report is ${WORDS[row.status as ProgressReportStatus]}, so it can no longer be edited. Corrections go in a new report.`);
  }

  const changes: Partial<repo.NewReport> = {};
  const previous: Record<string, unknown> = {};
  const next: Record<string, unknown> = {};
  const note = (key: keyof repo.NewReport, before: unknown, after: unknown) => {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    (changes as Record<string, unknown>)[key] = after;
    previous[key] = before;
    next[key] = after;
  };
  if (input.periodStart !== undefined) note('periodStart', row.periodStart, input.periodStart);
  if (input.periodEnd !== undefined) note('periodEnd', row.periodEnd, input.periodEnd);
  if (input.narrative !== undefined) note('narrative', row.narrative, input.narrative);
  if (input.reportedPercent !== undefined) note('reportedPercent', row.reportedPercent, input.reportedPercent === null ? null : dec(input.reportedPercent));
  if (input.workItems !== undefined) note('workItems', row.workItems, input.workItems);
  if (input.delaysConstraints !== undefined) note('delaysConstraints', row.delaysConstraints, input.delaysConstraints);
  if (Object.keys(changes).length === 0) return presentReport(row);

  const start = (changes.periodStart as string | undefined) ?? row.periodStart;
  const end = (changes.periodEnd as string | undefined) ?? row.periodEnd;
  if (end < start) throw new ValidationError('The period cannot end before it starts');

  return withTransaction(async (tx) => {
    const updated = await repo.updateReport(reportId, input.expectedVersion, changes, tx);
    if (!updated) throw stale();
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'progress_report.updated',
      entityType: 'progress_report',
      entityId: reportId,
      projectId,
      previousValue: { version: row.version, ...previous },
      newValue: { version: updated.version, ...next },
      requestId: meta.requestId,
    });
    return presentReport(updated);
  });
}

/** Sends the report to the project manager. A returned report is sent again the same way. */
export async function submitReport(actor: AuthContext, projectId: string, reportId: string, expectedVersion: number, meta: RequestMeta) {
  const row = await loadOwn(actor, projectId, reportId);
  await assertMove(actor, projectId, row.status as ProgressReportStatus, 'submitted');
  if (row.narrative.trim().length < 10) throw new ValidationError('Describe the work done in the period before sending the report');
  if (row.reportedPercent === null) throw new ValidationError('Say how far along the work is before sending the report');

  return withTransaction(async (tx) => {
    const updated = await repo.updateReport(reportId, expectedVersion, { status: 'submitted', submittedAt: new Date() }, tx);
    if (!updated) throw stale();
    // Sending the report answers the request it was written for. A returned report that is sent again leaves it as it is.
    if (row.requestId) {
      const request = await repo.findRequest(projectId, row.requestId, tx);
      if (request && request.status === 'open') await repo.updateRequest(request.id, request.version, { status: 'submitted', decidedBy: actor.userId, decidedAt: new Date() }, tx);
    }
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'progress_report.submitted',
      entityType: 'progress_report',
      entityId: reportId,
      projectId,
      previousValue: { status: row.status, version: row.version },
      newValue: { status: 'submitted', version: updated.version, reportedPercent: num(updated.reportedPercent) },
      requestId: meta.requestId,
    });
    return presentReport(updated);
  });
}

/** A consultant's view on a submitted report. It is advice: it never moves the report. */
export async function recommend(actor: AuthContext, projectId: string, reportId: string, input: RecommendationInput, meta: RequestMeta) {
  const row = await loadVisible(actor, projectId, reportId);
  if (!(await can(actor.userId, 'progress:review', { projectId }))) throw new ForbiddenError();
  if (row.createdBy === actor.userId) throw new ForbiddenError('You cannot recommend on your own report');
  if (row.status !== 'submitted') throw new ConflictError('Recommendations are made on a report that has been submitted and is waiting for the project manager');

  return withTransaction(async (tx) => {
    const made = await repo.insertRecommendation({ projectId, reportId, userId: actor.userId, stance: input.stance, comment: input.comment ?? null }, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'progress_report.recommended',
      entityType: 'progress_report',
      entityId: reportId,
      projectId,
      newValue: { stance: input.stance, comment: input.comment ?? null },
      requestId: meta.requestId,
    });
    return publicRecord(made);
  });
}

/**
 * The project manager signs the report off. The submitter's percentage stays as REPORTED; the project manager's own becomes
 * VERIFIED. When they differ the reason is required, and both are kept for good. Signing off also publishes the report to every
 * party (unless told not to), which is the first time the client can see it.
 */
export async function signOff(actor: AuthContext, projectId: string, reportId: string, input: SignOffInput, meta: RequestMeta) {
  const row = await loadVisible(actor, projectId, reportId);
  await assertMove(actor, projectId, row.status as ProgressReportStatus, 'signed_off');
  const reported = num(row.reportedPercent);
  if (reported === null) throw new ConflictError('This report has no reported percentage to verify');
  const verified = input.verifiedPercent ?? reported;
  const differs = !samePercent(verified, reported);
  if (differs && !input.reason) throw new ValidationError('Say why the verified figure differs from the reported one');

  return withTransaction(async (tx) => {
    const updated = await repo.updateReport(
      reportId,
      input.expectedVersion,
      {
        status: 'signed_off',
        verifiedPercent: dec(verified),
        verificationReason: input.reason ?? null,
        decidedBy: actor.userId,
        decidedAt: new Date(),
        visibility: input.publish ? 'all_parties' : row.visibility,
      },
      tx,
    );
    if (!updated) throw stale();
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'progress_report.signed_off',
      entityType: 'progress_report',
      entityId: reportId,
      projectId,
      previousValue: { status: row.status, version: row.version, visibility: row.visibility },
      newValue: { status: 'signed_off', version: updated.version, reportedPercent: reported, verifiedPercent: verified, visibility: updated.visibility },
      reason: input.reason ?? null,
      requestId: meta.requestId,
    });
    return presentReport(updated);
  });
}

export async function returnReport(actor: AuthContext, projectId: string, reportId: string, expectedVersion: number, reason: string, meta: RequestMeta) {
  const row = await loadVisible(actor, projectId, reportId);
  await assertMove(actor, projectId, row.status as ProgressReportStatus, 'returned');

  return withTransaction(async (tx) => {
    const updated = await repo.updateReport(reportId, expectedVersion, { status: 'returned', decisionReason: reason, decidedBy: actor.userId, decidedAt: new Date() }, tx);
    if (!updated) throw stale();
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'progress_report.returned',
      entityType: 'progress_report',
      entityId: reportId,
      projectId,
      previousValue: { status: row.status, version: row.version },
      newValue: { status: 'returned', version: updated.version },
      reason,
      requestId: meta.requestId,
    });
    return presentReport(updated);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// requests for reports

/** A request as the API shows it. Overdue is worked out here from the due date; it is never stored. */
function presentRequest(row: repo.RequestRow, report: repo.ReportRow | undefined) {
  const { createdAt, updatedAt, ...rest } = publicRecord(row);
  return {
    ...rest,
    createdAt,
    updatedAt,
    overdue: row.status === 'open' && row.dueDate < today(),
    report: report ? { id: report.id, reference: report.reference, status: report.status } : null,
  };
}

/** The project manager (and anyone with system-wide rights) sees every request. The contractor and the clerk of works see those addressed to their role. */
async function requestRoles(actor: AuthContext, projectId: string): Promise<ReportRequestRole[] | null> {
  if (await can(actor.userId, 'progress:request', { projectId })) return null;
  const role = (await getAccessSummary(actor.userId)).memberships.find((membership) => membership.projectId === projectId)?.role;
  return role === 'contractor_representative' || role === 'clerk_of_works' ? [role] : [];
}

async function loadRequest(actor: AuthContext, projectId: string, requestId: string): Promise<repo.RequestRow> {
  const row = await repo.findRequest(projectId, requestId);
  const roles = await requestRoles(actor, projectId);
  if (!row || (roles !== null && !roles.includes(row.requestedFromRole as ReportRequestRole))) throw new NotFoundError('Report request not found');
  return row;
}

export async function listRequests(actor: AuthContext, projectId: string, query: RequestListQuery) {
  const rows = await repo.listRequests(projectId, await requestRoles(actor, projectId), { status: query.status }, { limit: query.limit, offset: query.offset });
  const reports = await repo.reportsForRequests(rows.map((row) => row.id), await scopeFor(actor, projectId));
  return rows.map((row) => presentRequest(row, reports.find((report) => report.requestId === row.id)));
}

export async function createRequest(actor: AuthContext, projectId: string, input: CreateRequestInput, meta: RequestMeta) {
  if (input.requestedFromRole === 'clerk_of_works' && !(await projectHasClerkOfWorks(projectId))) throw new ValidationError('This project has no clerk of works');
  return withTransaction(async (tx) => {
    const row = await repo.insertRequest(
      { projectId, requestedFromRole: input.requestedFromRole, kind: input.kind, periodStart: input.periodStart, periodEnd: input.periodEnd, dueDate: input.dueDate, note: input.note ?? null, createdBy: actor.userId },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'report_request.created',
      entityType: 'report_request',
      entityId: row.id,
      projectId,
      newValue: { requestedFromRole: row.requestedFromRole, kind: row.kind, periodStart: row.periodStart, periodEnd: row.periodEnd, dueDate: row.dueDate },
      requestId: meta.requestId,
    });
    return presentRequest(row, undefined);
  });
}

/** The person it was asked from says there is no report for the period. The reason is kept. */
export async function skipRequest(actor: AuthContext, projectId: string, requestId: string, input: SkipRequestInput, meta: RequestMeta) {
  const row = await loadRequest(actor, projectId, requestId);
  const role = (await getAccessSummary(actor.userId)).memberships.find((membership) => membership.projectId === projectId)?.role;
  if (role !== row.requestedFromRole) throw new ForbiddenError('Only the person this report was requested from can say there is none');
  if (row.status !== 'open') throw new ConflictError('This request is no longer open');
  if (await repo.requestHasReport(row.id)) throw new ConflictError('A report has been started for this request. Send it, or ask the project manager to cancel the request.');
  return withTransaction(async (tx) => {
    const updated = await repo.updateRequest(requestId, input.expectedVersion, { status: 'skipped', skipReason: input.reason, decidedBy: actor.userId, decidedAt: new Date() }, tx);
    if (!updated) throw stale();
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'report_request.skipped',
      entityType: 'report_request',
      entityId: requestId,
      projectId,
      previousValue: { status: 'open' },
      newValue: { status: 'skipped' },
      reason: input.reason,
      requestId: meta.requestId,
    });
    return presentRequest(updated, undefined);
  });
}

/** The project manager withdraws a request that is no longer wanted. */
export async function cancelRequest(actor: AuthContext, projectId: string, requestId: string, expectedVersion: number, meta: RequestMeta) {
  const row = await loadRequest(actor, projectId, requestId);
  if (row.status !== 'open') throw new ConflictError('Only a request that is still open can be cancelled');
  return withTransaction(async (tx) => {
    const updated = await repo.updateRequest(requestId, expectedVersion, { status: 'cancelled', decidedBy: actor.userId, decidedAt: new Date() }, tx);
    if (!updated) throw stale();
    await recordAudit(tx, { actorUserId: actor.userId, action: 'report_request.cancelled', entityType: 'report_request', entityId: requestId, projectId, previousValue: { status: 'open' }, newValue: { status: 'cancelled' }, requestId: meta.requestId });
    return presentRequest(updated, undefined);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// the figures on the project page

/**
 * Three figures, side by side: where the programme says the project should be (from its ORIGINAL dates), where the latest report
 * says it is, and where the project manager has verified it to be. Each viewer only counts reports they may see, so the client's
 * figures move only when a report is signed off and published. The original end date is never changed; granted time shows
 * beside it as an extended date.
 */
export async function summary(actor: AuthContext, projectId: string) {
  const scope = await scopeFor(actor, projectId);
  const [dates, reportedRow, verifiedRow, totals, canSeeExtensions] = await Promise.all([
    repo.projectDates(projectId),
    repo.latestReport(projectId, scope, ['submitted', 'signed_off']),
    repo.latestReport(projectId, scope, ['signed_off']),
    repo.extensionTotals(projectId),
    can(actor.userId, 'extension:view', { projectId }),
  ]);
  // Who wrote the report behind each figure, and who signed one off. Only reports this viewer may see were counted, so no one is named
  // who is not already shown on the report itself.
  const names = await repo.userNames([reportedRow?.createdBy, verifiedRow?.decidedBy].filter((id): id is string => Boolean(id)));
  const end = dates?.end ?? null;
  return {
    originalStartDate: dates?.start ?? null,
    originalEndDate: end,
    plannedPercent: plannedPercent(dates?.start ?? null, end, today()),
    reported: reportedRow ? { reportId: reportedRow.id, reference: reportedRow.reference, percent: num(reportedRow.reportedPercent), periodEnd: reportedRow.periodEnd, submittedAt: reportedRow.submittedAt, byName: names.get(reportedRow.createdBy) ?? null, byOrganisationRole: reportedRow.authorOrganisationRole } : null,
    verified: verifiedRow ? { reportId: verifiedRow.id, reference: verifiedRow.reference, percent: num(verifiedRow.verifiedPercent), periodEnd: verifiedRow.periodEnd, signedOffAt: verifiedRow.decidedAt, signedOffByName: verifiedRow.decidedBy ? (names.get(verifiedRow.decidedBy) ?? null) : null } : null,
    extension: {
      grantedDays: totals.grantedDays,
      extendedEndDate: end && totals.grantedDays > 0 ? addDays(end, totals.grantedDays) : null,
      pending: canSeeExtensions ? totals.pending : null,
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// extensions of time

export async function requestExtension(actor: AuthContext, projectId: string, input: CreateExtensionInput, meta: RequestMeta) {
  return withTransaction(async (tx) => {
    const reference = await nextReference(tx, projectId, 'extension_request');
    const row = await repo.insertExtension({ projectId, reference, requestedBy: actor.userId, requestedDays: input.requestedDays, reason: input.reason, status: 'requested', visibility: 'contractor' }, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'extension.requested',
      entityType: 'extension_request',
      entityId: row.id,
      projectId,
      newValue: { reference, requestedDays: input.requestedDays },
      reason: input.reason,
      requestId: meta.requestId,
    });
    return publicRecord(row);
  });
}

export async function listExtensions(actor: AuthContext, projectId: string, query: ExtensionListQuery) {
  const visibilities = await getVisibleVisibilities(actor.userId, 'extension:view', projectId);
  const rows = await repo.listExtensions(projectId, visibilities, { status: query.status }, { limit: query.limit, offset: query.offset });
  return rows.map(publicRecord);
}

async function loadVisibleExtension(actor: AuthContext, projectId: string, extensionId: string): Promise<repo.ExtensionRow> {
  const visibilities = await getVisibleVisibilities(actor.userId, 'extension:view', projectId);
  const row = await repo.findExtension(projectId, extensionId);
  if (!row || !visibilities.includes(row.visibility as never)) throw new NotFoundError('Request not found');
  return row;
}

/** The person who asked may take the request back, while it still waits for a decision. */
export async function withdrawExtension(actor: AuthContext, projectId: string, extensionId: string, expectedVersion: number, meta: RequestMeta) {
  const row = await loadVisibleExtension(actor, projectId, extensionId);
  if (row.requestedBy !== actor.userId) throw new ForbiddenError('Only the person who made the request can withdraw it');
  if (row.status !== 'requested') throw new ConflictError('This request has already been dealt with.');

  return withTransaction(async (tx) => {
    const updated = await repo.updateExtension(extensionId, expectedVersion, { status: 'withdrawn' }, tx);
    if (!updated) throw stale();
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'extension.withdrawn',
      entityType: 'extension_request',
      entityId: extensionId,
      projectId,
      previousValue: { status: 'requested', version: row.version },
      newValue: { status: 'withdrawn', version: updated.version },
      requestId: meta.requestId,
    });
    return publicRecord(updated);
  });
}

/**
 * The project manager grants or declines. The days granted may differ from the days asked for; when they do, or when a request
 * is declined, the reason is required. The project's original end date is untouched: granted days are added on top of it.
 */
export async function decideExtension(actor: AuthContext, projectId: string, extensionId: string, input: DecideExtensionInput, meta: RequestMeta) {
  const row = await loadVisibleExtension(actor, projectId, extensionId);
  if (row.status !== 'requested') throw new ConflictError('This request has already been dealt with.');

  const granting = input.decision === 'grant';
  const days = granting ? (input.grantedDays ?? row.requestedDays) : null;
  if (!granting && !input.reason) throw new ValidationError('Say why the request is declined');
  if (granting && days !== row.requestedDays && !input.reason) throw new ValidationError('Say why a different number of days is granted');

  return withTransaction(async (tx) => {
    const updated = await repo.updateExtension(
      extensionId,
      input.expectedVersion,
      { status: granting ? 'granted' : 'declined', grantedDays: days, decisionReason: input.reason ?? null, decidedBy: actor.userId, decidedAt: new Date() },
      tx,
    );
    if (!updated) throw stale();
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: granting ? 'extension.granted' : 'extension.declined',
      entityType: 'extension_request',
      entityId: extensionId,
      projectId,
      previousValue: { status: 'requested', version: row.version, requestedDays: row.requestedDays },
      newValue: { status: updated.status, version: updated.version, grantedDays: days },
      reason: input.reason ?? null,
      requestId: meta.requestId,
    });
    return publicRecord(updated);
  });
}
