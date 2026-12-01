import { withTransaction, type Tx } from '../../database/transaction.js';
import { type InstructionStatus, type Visibility } from '../../shared/constants/database.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { diffRecord } from '../../shared/utils/record-changes.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { requiredPermission } from '../../shared/workflow/state-machine.js';
import { listAuditEntries, recordAudit } from '../audit-logs/index.js';
import { countAttachmentsUploadedBy } from '../attachments/index.js';
import { can, getVisibleVisibilities } from '../authorization/index.js';
import { projectHasClerkOfWorks } from '../projects/index.js';
import { waitingInstructions } from '../home/index.js';
import { notifyInstruction, type InstructionNotice } from '../notifications/index.js';
import { nextReference } from '../reference-counters/index.js';
import * as repo from './site-instructions.repository.js';
import { renderInstructionSheet } from './site-instructions.pdf.js';
import type { CreateInstructionInput, ListQuery, ResponseInput, TransitionInput, UpdateDraftInput, AmendInstructionInput } from './site-instructions.validation.js';
import { INSTRUCTION_WORKFLOW } from './site-instructions.workflow.js';

export interface RequestMeta {
  requestId: string;
  /** Set when the person acted through a link in an email, or PLENG recorded it for them; it is written on the audit entry. */
  channel?: 'email_link' | 'recorded' | 'guest_page';
  /** With channel 'recorded': who wrote it down, how the contractor said it, and when. */
  recorded?: { by: string; byName: string; method: string; happenedAt: Date };
}

/** What the audit entry says about how the action came in. */
function channelMetadata(meta: RequestMeta): Record<string, unknown> | null {
  if (meta.channel === 'recorded' && meta.recorded) {
    return { channel: 'recorded', recordedBy: meta.recorded.by, recordedByName: meta.recorded.byName, method: meta.recorded.method, happenedAt: meta.recorded.happenedAt.toISOString() };
  }
  return meta.channel ? { channel: meta.channel } : null;
}

const CLOSED: readonly InstructionStatus[] = ['completed', 'withdrawn'];

/** The part of an instruction row that the notification rules need. */
function noticeFor(
  event: InstructionNotice['event'],
  actor: AuthContext,
  row: repo.InstructionRow,
  note?: string | null,
): InstructionNotice {
  return {
    event,
    actorUserId: actor.userId,
    projectId: row.projectId,
    instruction: {
      id: row.id,
      reference: row.reference,
      title: row.title,
      assignedProjectOrganisationId: row.assignedProjectOrganisationId,
      createdBy: row.createdBy,
      issuedBy: row.issuedBy,
      siteVisitId: row.siteVisitId ?? null,
    },
    note,
  };
}

const issuedEvent = (row: repo.InstructionRow) => (row.followsInstructionId ? 'instruction.follow_up_issued' : 'instruction.issued');

/** Which status moves are announced, and as what. Moves not listed (paused, withdrawn, reopened, resumed) tell no one for now. */
function transitionEvent(from: InstructionStatus, to: InstructionStatus, row: repo.InstructionRow): InstructionNotice['event'] | null {
  // Work sent back by a verifier goes to the contractor's list again; it is not a new acknowledgement.
  if ((to === 'issued' || to === 'acknowledged' || to === 'in_progress') && IN_VERIFICATION.includes(from)) return 'instruction.sent_back';
  if (to === 'issued') return issuedEvent(row);
  if (to === 'acknowledged') return 'instruction.acknowledged';
  if (to === 'submitted_for_verification') return 'instruction.submitted';
  if (to === 'site_verified') return 'instruction.site_verified';
  if (to === 'completed') return 'instruction.completed';
  if (to === 'withdrawn' && from !== 'draft') return 'instruction.withdrawn';
  return null;
}

/** Overdue is computed, never stored (Engineering Rule 1). */
function present(row: repo.InstructionRow) {
  const today = new Date().toISOString().slice(0, 10);
  const status = row.status as InstructionStatus;
  const isOverdue = row.dueDate !== null && row.dueDate < today && !CLOSED.includes(status) && status !== 'draft';
  return { ...publicRecord(row), isOverdue };
}

async function viewerScope(actor: AuthContext, projectId: string) {
  const visibilities = await getVisibleVisibilities(actor.userId, 'instruction:view', projectId);
  // Drafts are PLENG's working copy: the organisations that see internal records see them, and the person who wrote a draft always sees their own
  // (the clerk of works writes instructions from the client's side, and must be able to issue what they wrote).
  return { visibilities, includeDrafts: visibilities.includes('internal'), authorId: actor.userId };
}

/** A record the viewer may not see looks the same as one that does not exist. */
async function getVisibleOrThrow(actor: AuthContext, projectId: string, id: string, executor?: Tx) {
  const row = await repo.findInstruction(projectId, id, executor);
  if (!row) throw new NotFoundError('Instruction not found');
  const scope = await viewerScope(actor, projectId);
  const allowed =
    scope.visibilities.includes(row.visibility as Visibility) && (row.status !== 'draft' || scope.includeDrafts || row.createdBy === scope.authorId);
  if (!allowed) throw new NotFoundError('Instruction not found');
  return row;
}

/** The title when none was given: the first line of what the contractor must do, kept short. */
export function titleFor(title: string | undefined, body: string): string {
  const given = title?.trim();
  if (given) return given;
  const firstLine = (body.split('\n').find((line) => line.trim().length > 0) ?? body).trim();
  return firstLine.length > 80 ? `${firstLine.slice(0, 79).trimEnd()}\u2026` : firstLine;
}

async function checkLinks(
  projectId: string,
  input: Pick<CreateInstructionInput, 'siteVisitId' | 'observationId' | 'suggestionId' | 'assignedProjectOrganisationId' | 'followsInstructionId'>,
  executor?: Tx,
) {
  if (input.siteVisitId && !(await repo.siteVisitExists(projectId, input.siteVisitId, executor))) {
    throw new ValidationError('siteVisitId does not belong to this project');
  }
  if (input.observationId && !(await repo.observationExists(projectId, input.observationId, executor))) {
    throw new ValidationError('observationId does not belong to this project');
  }
  if (input.suggestionId) {
    const status = await repo.suggestionStatus(projectId, input.suggestionId, executor);
    if (!status) throw new ValidationError('suggestionId does not belong to this project');
    // Only a suggestion the project manager has accepted can be acted on. Writing the instruction changes nothing on the suggestion.
    if (status !== 'accepted') throw new ValidationError('An instruction can only be written from an accepted suggestion');
  }
  if (input.followsInstructionId) {
    const earlier = await repo.findInstruction(projectId, input.followsInstructionId, executor);
    if (!earlier) throw new ValidationError('followsInstructionId does not belong to this project');
    if (earlier.status === 'draft') throw new ValidationError('A follow-up goes with an instruction that has been issued');
  }
  if (input.assignedProjectOrganisationId && !(await repo.projectOrganisationInProject(projectId, input.assignedProjectOrganisationId, executor))) {
    throw new ValidationError('assignedProjectOrganisationId does not belong to this project');
  }
}

export async function createInstruction(actor: AuthContext, projectId: string, input: CreateInstructionInput, meta: RequestMeta, outer?: Tx, options?: { issueNow?: boolean }) {
  // Nobody writes a record that they themselves could not read: the clerk of works, who is on the client's side, cannot choose PLENG-only or contractor-only.
  await checkLinks(projectId, input, outer);
  const discipline = input.disciplineKey ? await repo.findDisciplineByKey(input.disciplineKey, outer) : null;
  if (input.disciplineKey && !discipline) throw new ValidationError(`Unknown discipline "${input.disciplineKey}"`);

  const run = async (tx: Tx) => {
    const reference = await nextReference(tx, projectId, 'instruction');
    const row = await repo.insertInstruction(
      {
        projectId,
        reference,
        siteVisitId: input.siteVisitId ?? null,
        observationId: input.observationId ?? null,
        suggestionId: input.suggestionId ?? null,
        title: titleFor(input.title, input.body),
        body: input.body,
        followsInstructionId: input.followsInstructionId ?? null,
        instructionType: input.instructionType,
        dueDate: input.dueDate,
        disciplineId: discipline?.id ?? null,
        assignedProjectOrganisationId: input.assignedProjectOrganisationId ?? null,
        // Everything in the Site Instruction Book is read by every party, all the time.
        visibility: 'all_parties',
        createdBy: actor.userId,
      },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'instruction.created',
      entityType: 'instruction',
      entityId: row.id,
      projectId,
      newValue: { reference, status: row.status, instructionType: row.instructionType, followsInstructionId: row.followsInstructionId, suggestionId: row.suggestionId, dueDate: row.dueDate },
      requestId: meta.requestId,
    });
    if (!options?.issueNow) return present(row);
    // "Issue now": the same steps as the issue transition, recorded as two audit entries (created, then issued).
    const issued = await repo.transitionInstruction(projectId, row.id, 'draft', 'issued', { issuedBy: actor.userId, issuedAt: new Date() }, tx);
    if (!issued) throw new ConflictError('The instruction could not be issued');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'instruction.issued',
      entityType: 'instruction',
      entityId: row.id,
      projectId,
      previousValue: { status: 'draft' },
      newValue: { status: 'issued' },
      reason: null,
      requestId: meta.requestId,
    });
    await notifyInstruction(tx, noticeFor(issuedEvent(issued), actor, issued));
    return present(issued);
  };
  return outer ? run(outer) : withTransaction(run);
}

export async function updateDraft(actor: AuthContext, projectId: string, id: string, input: UpdateDraftInput, meta: RequestMeta) {
  const current = await getVisibleOrThrow(actor, projectId, id);
  if (current.status !== 'draft') throw new ConflictError('Only a draft instruction can be edited');
  if (current.createdBy !== actor.userId) throw new ForbiddenError('Only the person who wrote this draft can edit it');
  if (input.assignedProjectOrganisationId) await checkLinks(projectId, { assignedProjectOrganisationId: input.assignedProjectOrganisationId });

  const { expectedVersion, ...fields } = input;
  const changes = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));

  return withTransaction(async (tx) => {
    const row = await repo.updateDraft(projectId, id, expectedVersion, changes, tx);
    if (!row) throw new ConflictError('The draft was changed by someone else. Reload and try again.');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'instruction.draft_updated',
      entityType: 'instruction',
      entityId: id,
      projectId,
      previousValue: { version: expectedVersion },
      newValue: { version: row.version, fields: Object.keys(changes) },
      requestId: meta.requestId,
    });
    return present(row);
  });
}

/**
 * Changes an instruction that has been issued but not yet acknowledged. Never silent: it needs a reason, bumps the amendment count, and the before and
 * after of every changed field go into the history that the contractor can read.
 */
export async function amendInstruction(actor: AuthContext, projectId: string, id: string, input: AmendInstructionInput, meta: RequestMeta) {
  const current = await getVisibleOrThrow(actor, projectId, id);
  if (current.status === 'draft') throw new ConflictError('A draft is edited directly. Only an issued instruction is amended.');
  // Once the contractor has acknowledged it, it is what they are working to: it is no longer edited, and a follow-up is issued instead.
  if (current.status !== 'issued') {
    throw new ConflictError('The contractor has already acknowledged this instruction, so it can no longer be edited. Issue a follow-up instruction instead.');
  }
  // Only the person who wrote it may edit it, and never silently: it is marked on the instruction. Anyone else issues a follow-up.
  const mayEdit = await can(actor.userId, 'instruction:amend', { projectId, visibility: current.visibility as Visibility });
  if (!mayEdit) throw new ForbiddenError('Only the people who write instructions can edit one');
  if (current.createdBy !== actor.userId) throw new ForbiddenError('Only the person who wrote this instruction can edit it. Issue a follow-up instruction instead.');
  if (input.assignedProjectOrganisationId) await checkLinks(projectId, { assignedProjectOrganisationId: input.assignedProjectOrganisationId });

  const { changes, previous, next } = diffRecord(current, {
    title: input.title,
    body: input.body,
    dueDate: input.dueDate,
    assignedProjectOrganisationId: input.assignedProjectOrganisationId,
    instructionType: input.instructionType,
  });
  if (Object.keys(changes).length === 0) throw new ValidationError('Nothing would change. Change at least one field.');

  return withTransaction(async (tx) => {
    const row = await repo.amendInstruction(projectId, id, input.expectedVersion, changes, tx);
    if (!row) throw new ConflictError('The instruction was changed by someone else. Reload and try again.');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'instruction.amended',
      entityType: 'instruction',
      entityId: id,
      projectId,
      previousValue: { version: current.version, amendment: current.amendmentCount, ...previous },
      newValue: { version: row.version, amendment: row.amendmentCount, ...next },
      reason: input.reason,
      requestId: meta.requestId,
    });
    await notifyInstruction(tx, noticeFor('instruction.amended', actor, row, input.reason));
    // Amending is the writer's answer to a question or a decline: the ball goes back to the contractor.
    if (await repo.openAsk(id, tx)) {
      await repo.insertResponse({ instructionId: id, projectId, kind: 'clarification_reply', body: `Amended: ${input.reason}`, authorUserId: actor.userId }, tx);
    }
    return present(row);
  });
}

export async function listInstructions(actor: AuthContext, projectId: string, query: ListQuery) {
  const scope = await viewerScope(actor, projectId);
  const rows = await repo.listInstructions(projectId, scope, { status: query.status, instructionType: query.instructionType, siteVisitId: query.siteVisitId }, { limit: query.limit, offset: query.offset });
  // Which of these wait on the viewer: the same answer the sidebar's number is made from.
  const waiting = new Set((await waitingInstructions(actor, projectId)).map((entry) => entry.id));
  // Where the contractor's last word is a question or a decline nobody has answered, the ball is with the writer: say what was asked.
  const asks = await repo.openAsks(rows.filter((row) => !['draft', 'withdrawn', 'completed'].includes(row.status)).map((row) => row.id));
  // Receipt: an instruction reaching a contractor representative's screen for the first time is recorded (once).
  const seen = new Map<string, Date>();
  if (await can(actor.userId, 'instruction:acknowledge', { projectId })) {
    const at = new Date();
    for (const id of await repo.markContractorFirstSeen(rows.filter((row) => row.status !== 'draft' && !row.contractorFirstSeenAt).map((row) => row.id), actor.userId, at)) seen.set(id, at);
  }
  return rows.map((row) => ({
    ...present(row),
    ...(seen.has(row.id) ? { contractorFirstSeenAt: seen.get(row.id)!, contractorFirstSeenBy: actor.userId } : {}),
    awaitingYou: waiting.has(row.id),
    openAsk: asks.get(row.id) ?? null,
  }));
}

export const TYPE_LABEL: Record<string, string> = {
  defect_rectification: 'Defect rectification',
  design_clarification: 'Design clarification / RFI response',
  design_change: 'Design change',
  hse_compliance: 'Health, safety and environment compliance',
  quality_testing: 'Quality control and material testing',
  work_sequence: 'Work sequence and coordination',
  suspension_hold: 'Suspension / hold work',
  site_logistics: 'Site logistics and access',
  statutory_compliance: 'Statutory and authority compliance',
};
export const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft', issued: 'Issued', acknowledged: 'Acknowledged', in_progress: 'In progress', submitted_for_verification: 'Submitted for verification',
  site_verified: 'Verified on site', completed: 'Completed', paused: 'Paused', withdrawn: 'Withdrawn', reopened: 'Reopened', on_hold: 'On hold',
};

/** One line of an instruction's printed history: who did what and when, with the reason, and for an amendment what changed. */
export interface TimelineEvent {
  at: Date;
  who: string;
  label: string;
  note: string | null;
  changes: { field: string; before: string; after: string }[];
}

const EVENT_LABEL: Record<string, string> = {
  'instruction.created': 'Drafted',
  'instruction.draft_updated': 'Draft edited',
  'instruction.issued': 'Issued to the contractor',
  'instruction.acknowledged': 'Acknowledged by the contractor',
  'instruction.amended': 'Amended',
  'instruction.submitted': 'Work submitted for verification',
  'instruction.site_verified': 'Verified on site',
  'instruction.sent_back': 'Sent back to the contractor for correction',
  'instruction.completed': 'Verified and closed',
  'instruction.withdrawn': 'Withdrawn',
  'instruction.follow_up_issued': 'Follow-up instruction issued',
  'instruction.followup_recorded': 'Checked at a site visit',
  'instruction.reply_added': 'Contractor reply',
  'instruction.reply_decided': 'Reply answered',
};
const RESPONSE_LABEL: Record<string, string> = { response: 'Contractor response', clarification_request: 'Clarification asked', clarification_reply: 'Clarification answered', decline: 'Contractor declined' };
const FIELD_LABEL: Record<string, string> = { title: 'Title', body: 'Description', dueDate: 'Required completion date', assignedProjectOrganisationId: 'Assigned to', instructionType: 'Type' };

const humanise = (action: string): string => {
  const text = action.replace(/^instruction\./, '').replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/**
 * The printed history of several instructions at once, oldest event first, each limited to what the viewer may see. It is the same history
 * as getHistory, with the people's names, the responses and questions in between, and the before and after of every amendment.
 * An instruction the viewer cannot see is left out, not an error, so a whole page can be printed.
 */
export async function instructionTimelines(actor: AuthContext, projectId: string, ids: string[]): Promise<Record<string, TimelineEvent[]>> {
  const scope = await viewerScope(actor, projectId);
  const perInstruction = await Promise.all(
    ids.map(async (id) => {
      const row = await repo.findInstruction(projectId, id);
      const allowed = row && scope.visibilities.includes(row.visibility as Visibility) && (row.status !== 'draft' || scope.includeDrafts || row.createdBy === scope.authorId);
      if (!allowed) return null;
      const [audit, responses] = await Promise.all([
        listAuditEntries({ projectId, entity: { type: 'instruction', id } }, { limit: 200, offset: 0 }),
        repo.listResponses(id),
      ]);
      return { id, audit: audit.items, responses };
    }),
  );
  const visible = perInstruction.filter((item): item is NonNullable<typeof item> => item !== null);
  const userIds = new Set<string>();
  for (const item of visible) {
    item.audit.forEach((entry) => entry.actorUserId && userIds.add(entry.actorUserId));
    item.responses.forEach((response) => userIds.add(response.authorUserId));
  }
  const names = await repo.historyNames(projectId, [...userIds]);
  const who = (userId: string | null): string => (userId ? (names.users.get(userId) ?? 'A team member') : 'The system');
  const show = (field: string, value: unknown): string => {
    if (value === null || value === undefined || value === '') return 'Not set';
    const text = String(value);
    if (field === 'assignedProjectOrganisationId') return names.organisations.get(text) ?? 'Another organisation';
    if (field === 'instructionType') return TYPE_LABEL[text] ?? text;
    if (field === 'dueDate' && /^\d{4}-\d{2}-\d{2}$/.test(text)) {
      const [year, month, day] = text.split('-').map(Number);
      return new Date(Date.UTC(year!, month! - 1, day!)).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
    }
    return text;
  };

  const result: Record<string, TimelineEvent[]> = {};
  for (const item of visible) {
    const events: TimelineEvent[] = [];
    for (const entry of [...item.audit].reverse()) {
      if (!scope.includeDrafts && DRAFTING_ACTIONS.has(entry.action)) continue;
      // Responses are listed from their own table, with the words that were written.
      if (entry.action === 'instruction.response_added') continue;
      const before = (entry.previousValue ?? {}) as Record<string, unknown>;
      const after = (entry.newValue ?? {}) as Record<string, unknown>;
      const changes =
        entry.action === 'instruction.amended'
          ? Object.keys(after)
              .filter((field) => field in FIELD_LABEL)
              .map((field) => ({ field: FIELD_LABEL[field]!, before: show(field, before[field]), after: show(field, after[field]) }))
          : [];
      const sentBack = (entry.action === 'instruction.acknowledged' || entry.action === 'instruction.in_progress') && IN_VERIFICATION.includes(String(before['status']) as InstructionStatus);
      const label = sentBack ? EVENT_LABEL['instruction.sent_back']! : (EVENT_LABEL[entry.action] ?? humanise(entry.action));
      events.push({ at: entry.occurredAt, who: who(entry.actorUserId), label, note: entry.reason, changes });
    }
    for (const response of item.responses) {
      events.push({ at: response.createdAt, who: who(response.authorUserId), label: RESPONSE_LABEL[response.kind] ?? 'Response', note: response.body, changes: [] });
    }
    events.sort((first, second) => first.at.getTime() - second.at.getTime());
    result[item.id] = events;
  }
  return result;
}

/** The instruction as a printed form, for anyone who may see it. The access rule is the same as reading it on screen. */
export async function instructionSheet(actor: AuthContext, projectId: string, id: string, options: { compress?: boolean } = {}) {
  const row = await getVisibleOrThrow(actor, projectId, id);
  const context = await repo.sheetContext(projectId, row);
  const buffer = await renderInstructionSheet(
    {
      reference: row.reference,
      title: row.title,
      body: row.body,
      typeLabel: row.instructionType ? (TYPE_LABEL[row.instructionType] ?? row.instructionType) : 'Not set',
      statusLabel: STATUS_LABEL[row.status] ?? row.status,
      amendmentCount: row.amendmentCount,
      isDraft: row.status === 'draft',
      issuedOn: row.issuedAt,
      createdOn: row.createdAt,
      dueDate: row.dueDate,
      ...context,
      printedOn: new Date(),
    },
    options,
  );
  return { buffer, filename: `${context.project.reference}-${row.reference}.pdf`.replace(/[^A-Za-z0-9._-]/g, '_') };
}

export async function getInstruction(actor: AuthContext, projectId: string, id: string) {
  const row = await getVisibleOrThrow(actor, projectId, id);
  // Receipt: the contractor representative opening an issued instruction for the first time is recorded (once).
  if (row.status !== 'draft' && !row.contractorFirstSeenAt && (await can(actor.userId, 'instruction:acknowledge', { projectId }))) {
    const at = new Date();
    if ((await repo.markContractorFirstSeen([id], actor.userId, at)).length > 0) return present({ ...row, contractorFirstSeenAt: at, contractorFirstSeenBy: actor.userId });
  }
  return present(row);
}

const IN_VERIFICATION: readonly InstructionStatus[] = ['submitted_for_verification', 'site_verified'];
/** Moves that send work back to the contractor. 'acknowledged' is the current one; 'in_progress' is the legacy one. */
const isSendBack = (from: InstructionStatus, to: InstructionStatus): boolean => IN_VERIFICATION.includes(from) && (to === 'issued' || to === 'acknowledged' || to === 'in_progress');

/**
 * Verification has two steps, and the workflow config says who may take each. The rules that depend on more than a role are here:
 * either verifier can send work back (with a reason); the clerk of works must have attached their evidence and say what they checked;
 * and the project manager closes it directly only when there is no clerk of works, or says why they are not waiting for them.
 */
async function applyVerificationRules(actor: AuthContext, projectId: string, id: string, from: InstructionStatus, to: InstructionStatus, comment: string): Promise<void> {
  if (IN_VERIFICATION.includes(from) && (to === 'site_verified' || to === 'completed')) {
    // Whoever wrote the finished work down for the contractor cannot also be the one who checks it.
    const page = await listAuditEntries({ projectId, entity: { type: 'instruction', id } }, { limit: 200, offset: 0 });
    const submitted = page.items.find((entry) => entry.action === 'instruction.submitted_for_verification');
    if ((submitted?.metadata as { recordedBy?: string } | null)?.recordedBy === actor.userId) {
      throw new ForbiddenError('You recorded this finished work for the contractor, so someone else must check it.');
    }
  }
  if (to === 'submitted_for_verification' && comment.length < 5) throw new ValidationError('Say what was done');
  if (isSendBack(from, to) && comment.length < 5) throw new ValidationError('Say what must be corrected before the work goes back to the contractor');
  if (to === 'site_verified') {
    if (comment.length < 5) throw new ValidationError('Say what you checked on site');
    if ((await countAttachmentsUploadedBy(projectId, 'instruction', id, actor.userId)) < 1) {
      throw new ValidationError('Attach your evidence (a photograph of the work) before verifying on site');
    }
  }
  if (to === 'completed' && from !== 'site_verified' && (await projectHasClerkOfWorks(projectId)) && comment.length < 5) {
    throw new ValidationError('The clerk of works has not verified this on site. Say why you are closing it without them');
  }
}

export async function transition(actor: AuthContext, projectId: string, id: string, input: TransitionInput, meta: RequestMeta, outer?: Tx) {
  const current = await getVisibleOrThrow(actor, projectId, id, outer);
  const from = current.status as InstructionStatus;
  const permission = requiredPermission(INSTRUCTION_WORKFLOW, from, input.to);
  if (!permission) throw new ConflictError('This instruction is not in a state where that can be done.');
  const visibility = current.visibility as Visibility;
  let allowed = await can(actor.userId, permission, { projectId, visibility });
  // Either verifier (the clerk of works, or the project manager) may send work back to the contractor.
  if (!allowed && isSendBack(from, input.to)) {
    allowed = (await can(actor.userId, 'instruction:verify_site', { projectId, visibility })) || (await can(actor.userId, 'instruction:verify', { projectId, visibility }));
  }
  // A consultant may verify and close an instruction they wrote themselves; the project manager closes any.
  if (!allowed && input.to === 'completed' && (current.createdBy === actor.userId || current.issuedBy === actor.userId)) {
    allowed = await can(actor.userId, 'instruction:close_own', { projectId, visibility });
  }
  // The Project Lead and the project manager may withdraw an issued instruction, whoever issued it.
  const withdrawing = input.to === 'withdrawn' && from !== 'draft';
  if (!allowed && withdrawing) allowed = await can(actor.userId, 'instruction:withdraw', { projectId, visibility });
  if (!allowed) throw new ForbiddenError();
  if (withdrawing && (input.comment?.trim().length ?? 0) < 5) throw new ValidationError('Say why the instruction is being withdrawn');
  await applyVerificationRules(actor, projectId, id, from, input.to, input.comment?.trim() ?? '');

  const run = async (tx: Tx) => {
    const issuing = input.to === 'issued';
    const row = await repo.transitionInstruction(
      projectId,
      id,
      from,
      input.to,
      issuing ? { issuedBy: actor.userId, issuedAt: new Date() } : {},
      tx,
    );
    if (!row) throw new ConflictError('The instruction was changed by someone else. Reload and try again.');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: `instruction.${input.to}`,
      entityType: 'instruction',
      entityId: id,
      projectId,
      previousValue: { status: from },
      newValue: { status: input.to },
      reason: input.comment ?? null,
      requestId: meta.requestId,
      metadata: channelMetadata(meta),
    });
    const event = transitionEvent(from, input.to, row);
    if (event) await notifyInstruction(tx, noticeFor(event, actor, row, input.comment));
    return present(row);
  };
  return outer ? run(outer) : withTransaction(run);
}

// ---------------------------------------------------------------------------------------------------------------------
// The set of instructions from one inspection. They are written as drafts during the walk-round, then at the closing meeting the
// team issues them together and the contractor acknowledges them together (the signed Site Instruction Book is the proof).
// ---------------------------------------------------------------------------------------------------------------------

export interface VisitAcknowledgement {
  /** The contractor representative, acting as themselves. */
  rep: AuthContext;
  recordedBy: string;
  recordedByName: string;
  method: string;
  happenedAt: Date;
}

/** The unresolved drafts of an inspection: what must be issued or discarded before it can close. */
export async function visitDrafts(projectId: string, visitId: string, executor?: Tx) {
  return repo.listVisitInstructions(projectId, visitId, ['draft'], executor);
}

/** Issued instructions of an inspection that the contractor has not acknowledged yet. */
export async function visitAwaitingAcknowledgement(projectId: string, visitId: string, executor?: Tx) {
  return repo.listVisitInstructions(projectId, visitId, ['issued'], executor);
}

/** Acknowledges every issued instruction of an inspection as the contractor representative, written down by whoever recorded it. Returns how many. */
export async function acknowledgeVisitSet(projectId: string, visitId: string, acknowledgement: VisitAcknowledgement, meta: RequestMeta, tx: Tx): Promise<number> {
  const { rep, recordedBy, recordedByName, method, happenedAt } = acknowledgement;
  const waiting = await repo.listVisitInstructions(projectId, visitId, ['issued'], tx);
  // Done by the contractor themselves it is a plain acknowledgement; written down by PLENG it carries who wrote it, how and when.
  const via: RequestMeta = rep.userId === recordedBy ? { requestId: meta.requestId } : { requestId: meta.requestId, channel: 'recorded', recorded: { by: recordedBy, byName: recordedByName, method, happenedAt } };
  for (const row of waiting) await transition(rep, projectId, row.id, { to: 'acknowledged' }, via, tx);
  return waiting.length;
}

/**
 * Settles an inspection's drafts inside the caller's transaction: every draft is issued or discarded (none is left in limbo), then,
 * when the contractor acknowledged at the meeting, every issued instruction of the inspection is acknowledged as the contractor
 * (recorded by the person who wrote it down). All of it commits or none of it does.
 */
export async function settleVisitInstructions(
  actor: AuthContext,
  projectId: string,
  visitId: string,
  input: { issueIds: string[]; discardIds: string[]; acknowledgement?: VisitAcknowledgement | undefined },
  meta: RequestMeta,
  tx: Tx,
): Promise<{ issued: number; discarded: number; acknowledged: number }> {
  const drafts = await repo.listVisitInstructions(projectId, visitId, ['draft'], tx);
  const known = new Set(drafts.map((draft) => draft.id));
  const chosen = [...input.issueIds, ...input.discardIds];
  if (new Set(chosen).size !== chosen.length) throw new ValidationError('An instruction cannot be both issued and discarded');
  if (chosen.some((id) => !known.has(id))) throw new ValidationError('Only the draft instructions of this inspection can be issued or discarded here');
  const unresolved = drafts.filter((draft) => !chosen.includes(draft.id));
  if (unresolved.length > 0) {
    throw new ConflictError(`Issue or discard every draft before closing the inspection: ${unresolved.map((draft) => draft.reference).join(', ')}`);
  }

  for (const id of input.issueIds) await transition(actor, projectId, id, { to: 'issued' }, meta, tx);
  for (const id of input.discardIds) await transition(actor, projectId, id, { to: 'withdrawn', comment: 'Discarded at the closing meeting' }, meta, tx);

  const acknowledged = input.acknowledgement ? await acknowledgeVisitSet(projectId, visitId, input.acknowledgement, meta, tx) : 0;
  return { issued: input.issueIds.length, discarded: input.discardIds.length, acknowledged };
}

/** Receipt by attendance: a contractor representative who was at the closing meeting has received every instruction of the inspection. */
export async function markVisitReceived(projectId: string, visitId: string, repUserId: string, at: Date, tx: Tx): Promise<number> {
  return repo.markVisitReceived(projectId, visitId, repUserId, at, tx);
}

/** Who wrote an action down for the contractor, how it was said, and when. Null for anything done directly. */
function recordedFrom(metadata: unknown): { byName: string; method: string; happenedAt: string } | null {
  const m = metadata as { channel?: string; recordedByName?: string; method?: string; happenedAt?: string } | null;
  return m?.channel === 'recorded' && m.recordedByName && m.method && m.happenedAt ? { byName: m.recordedByName, method: m.method, happenedAt: m.happenedAt } : null;
}

/** What is only ever PLENG's own drafting: the people it was never shared with do not see it in the history. */
const DRAFTING_ACTIONS = new Set(['instruction.created', 'instruction.draft_updated']);

/**
 * Full history for one instruction, oldest first. Same visibility rule as the instruction itself. People who cannot see PLENG's
 * internal records (the contractor, the client, the clerk of works) read the history of the instruction as it was issued to them:
 * the issue, the amendments, the responses, the verification. They do not see the drafting that came before.
 */
export async function getHistory(actor: AuthContext, projectId: string, id: string) {
  await getVisibleOrThrow(actor, projectId, id);
  const scope = await viewerScope(actor, projectId);
  const page = await listAuditEntries({ projectId, entity: { type: 'instruction', id } }, { limit: 200, offset: 0 });
  return [...page.items]
    .reverse()
    .filter((entry) => scope.includeDrafts || !DRAFTING_ACTIONS.has(entry.action))
    .map((entry) => ({
      at: entry.occurredAt,
      action: entry.action,
      actorUserId: entry.actorUserId,
      from: (entry.previousValue as { status?: string } | null)?.status ?? null,
      to: (entry.newValue as { status?: string } | null)?.status ?? null,
      comment: entry.reason,
      via: (entry.metadata as { channel?: string } | null)?.channel ?? null,
      recorded: recordedFrom(entry.metadata),
    }));
}

// Responses and clarifications sit beside the issued instruction. They never change it.
const RESPONSE_PERMISSION = {
  response: 'instruction:respond',
  clarification_request: 'instruction:respond',
  clarification_reply: 'instruction:create',
  decline: 'instruction:respond',
} as const;
const NO_RESPONSES: readonly InstructionStatus[] = ['draft', 'withdrawn', 'completed'];

export async function addResponse(actor: AuthContext, projectId: string, id: string, input: ResponseInput, meta: RequestMeta) {
  const current = await getVisibleOrThrow(actor, projectId, id);
  if (NO_RESPONSES.includes(current.status as InstructionStatus)) {
    throw new ConflictError('Responses cannot be added to this instruction in its current state.');
  }
  if (!(await can(actor.userId, RESPONSE_PERMISSION[input.kind], { projectId, visibility: current.visibility as Visibility }))) {
    throw new ForbiddenError();
  }
  return withTransaction(async (tx) => {
    const row = await repo.insertResponse(
      {
        instructionId: id,
        projectId,
        kind: input.kind,
        body: input.body,
        authorUserId: actor.userId,
        ...(meta.recorded ? { recordedBy: meta.recorded.by, recordedMethod: meta.recorded.method, happenedAt: meta.recorded.happenedAt } : {}),
      },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'instruction.response_added',
      entityType: 'instruction',
      entityId: id,
      projectId,
      newValue: { kind: input.kind },
      requestId: meta.requestId,
      metadata: channelMetadata(meta),
    });
    // A plain progress response tells no one; a question and its answer do.
    if (input.kind === 'decline') await notifyInstruction(tx, noticeFor('instruction.declined', actor, current, input.body));
    if (input.kind === 'clarification_request') await notifyInstruction(tx, noticeFor('instruction.clarification_requested', actor, current, input.body));
    if (input.kind === 'clarification_reply') await notifyInstruction(tx, noticeFor('instruction.clarification_replied', actor, current, input.body));
    return row;
  });
}

export async function listResponses(actor: AuthContext, projectId: string, id: string) {
  await getVisibleOrThrow(actor, projectId, id);
  return repo.listResponses(id);
}

export async function countInstructionsByVisit(actor: AuthContext, projectId: string) {
  const scope = await viewerScope(actor, projectId);
  return repo.countBySiteVisit(projectId, scope.visibilities, { includeDrafts: scope.includeDrafts, authorId: scope.authorId });
}
