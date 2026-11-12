import { withTransaction, type Tx } from '../../database/transaction.js';
import type { InstructionStatus, Visibility } from '../../shared/constants/database.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { diffRecord } from '../../shared/utils/record-changes.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { requiredPermission } from '../../shared/workflow/state-machine.js';
import { listAuditEntries, recordAudit } from '../audit-logs/index.js';
import { can, getVisibleVisibilities } from '../authorization/index.js';
import { nextReference } from '../reference-counters/index.js';
import * as repo from './site-instructions.repository.js';
import type { CreateInstructionInput, ListQuery, ResponseInput, TransitionInput, UpdateDraftInput, AmendInstructionInput } from './site-instructions.validation.js';
import { INSTRUCTION_WORKFLOW } from './site-instructions.workflow.js';

export interface RequestMeta {
  requestId: string;
}

const CLOSED: readonly InstructionStatus[] = ['completed', 'withdrawn'];

/** Overdue is computed, never stored (Engineering Rule 1). */
function present(row: repo.InstructionRow) {
  const today = new Date().toISOString().slice(0, 10);
  const status = row.status as InstructionStatus;
  const isOverdue = row.dueDate !== null && row.dueDate < today && !CLOSED.includes(status) && status !== 'draft';
  return { ...publicRecord(row), isOverdue };
}

async function viewerScope(actor: AuthContext, projectId: string) {
  const visibilities = await getVisibleVisibilities(actor.userId, 'instruction:view', projectId);
  // Drafts are the consultants' working copy. Only organisations that see internal records see them.
  return { visibilities, includeDrafts: visibilities.includes('internal') };
}

/** A record the viewer may not see looks the same as one that does not exist. */
async function getVisibleOrThrow(actor: AuthContext, projectId: string, id: string) {
  const row = await repo.findInstruction(projectId, id);
  if (!row) throw new NotFoundError('Instruction not found');
  const scope = await viewerScope(actor, projectId);
  const allowed =
    scope.visibilities.includes(row.visibility as Visibility) && (row.status !== 'draft' || scope.includeDrafts);
  if (!allowed) throw new NotFoundError('Instruction not found');
  return row;
}

async function checkLinks(
  projectId: string,
  input: Pick<CreateInstructionInput, 'siteVisitId' | 'observationId' | 'assignedProjectOrganisationId'>,
  executor?: Tx,
) {
  if (input.siteVisitId && !(await repo.siteVisitExists(projectId, input.siteVisitId, executor))) {
    throw new ValidationError('siteVisitId does not belong to this project');
  }
  if (input.observationId && !(await repo.observationExists(projectId, input.observationId, executor))) {
    throw new ValidationError('observationId does not belong to this project');
  }
  if (input.assignedProjectOrganisationId && !(await repo.projectOrganisationInProject(projectId, input.assignedProjectOrganisationId, executor))) {
    throw new ValidationError('assignedProjectOrganisationId does not belong to this project');
  }
}

export async function createInstruction(actor: AuthContext, projectId: string, input: CreateInstructionInput, meta: RequestMeta, outer?: Tx, options?: { issueNow?: boolean }) {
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
        title: input.title,
        body: input.body,
        priority: input.priority ?? (input.category === 'health_safety' ? 'high' : 'medium'),
        category: input.category,
        affectsBoq: input.affectsBoq,
        dueDate: input.dueDate ?? null,
        disciplineId: discipline?.id ?? null,
        assignedProjectOrganisationId: input.assignedProjectOrganisationId ?? null,
        visibility: input.visibility,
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
      newValue: { reference, status: row.status, priority: row.priority, category: row.category, affectsBoq: row.affectsBoq },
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
    return present(issued);
  };
  return outer ? run(outer) : withTransaction(run);
}

export async function updateDraft(actor: AuthContext, projectId: string, id: string, input: UpdateDraftInput, meta: RequestMeta) {
  const current = await getVisibleOrThrow(actor, projectId, id);
  if (current.status !== 'draft') throw new ConflictError('Only a draft instruction can be edited');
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

// An instruction that is finished, or no longer in force, is not amended: it is reopened, or replaced by a new one.
// (The requirements also list a 'superseded' status; it has not been added to the workflow yet.)
const NOT_AMENDABLE: readonly InstructionStatus[] = ['draft', 'completed', 'withdrawn'];

/**
 * Changes an instruction that has been issued. Never silent: it needs a reason, bumps the amendment count, and the before and
 * after of every changed field go into the history that the contractor can read.
 */
export async function amendInstruction(actor: AuthContext, projectId: string, id: string, input: AmendInstructionInput, meta: RequestMeta) {
  const current = await getVisibleOrThrow(actor, projectId, id);
  if (current.status === 'draft') throw new ConflictError('A draft is edited directly. Only an issued instruction is amended.');
  if (NOT_AMENDABLE.includes(current.status as InstructionStatus)) {
    throw new ConflictError(`A ${current.status} instruction cannot be amended`);
  }
  if (input.assignedProjectOrganisationId) await checkLinks(projectId, { assignedProjectOrganisationId: input.assignedProjectOrganisationId });

  const { changes, previous, next } = diffRecord(current, {
    title: input.title,
    body: input.body,
    priority: input.priority,
    dueDate: input.dueDate,
    assignedProjectOrganisationId: input.assignedProjectOrganisationId,
    category: input.category,
    affectsBoq: input.affectsBoq,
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
    return present(row);
  });
}

export async function listInstructions(actor: AuthContext, projectId: string, query: ListQuery) {
  const scope = await viewerScope(actor, projectId);
  const rows = await repo.listInstructions(projectId, scope, { status: query.status, category: query.category, affectsBoq: query.affectsBoq, siteVisitId: query.siteVisitId }, { limit: query.limit, offset: query.offset });
  return rows.map(present);
}

export async function getInstruction(actor: AuthContext, projectId: string, id: string) {
  return present(await getVisibleOrThrow(actor, projectId, id));
}

export async function transition(actor: AuthContext, projectId: string, id: string, input: TransitionInput, meta: RequestMeta) {
  const current = await getVisibleOrThrow(actor, projectId, id);
  const from = current.status as InstructionStatus;
  const permission = requiredPermission(INSTRUCTION_WORKFLOW, from, input.to);
  if (!permission) throw new ConflictError(`An instruction cannot move from ${from} to ${input.to}`);
  if (!(await can(actor.userId, permission, { projectId, visibility: current.visibility as Visibility }))) {
    throw new ForbiddenError();
  }

  return withTransaction(async (tx) => {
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
    });
    return present(row);
  });
}

/** Full history for one instruction, oldest first. Same visibility rule as the instruction itself. */
export async function getHistory(actor: AuthContext, projectId: string, id: string) {
  await getVisibleOrThrow(actor, projectId, id);
  const page = await listAuditEntries({ projectId, entity: { type: 'instruction', id } }, { limit: 200, offset: 0 });
  return [...page.items].reverse().map((entry) => ({
    at: entry.occurredAt,
    action: entry.action,
    actorUserId: entry.actorUserId,
    from: (entry.previousValue as { status?: string } | null)?.status ?? null,
    to: (entry.newValue as { status?: string } | null)?.status ?? null,
    comment: entry.reason,
  }));
}

// Responses and clarifications sit beside the issued instruction. They never change it.
const RESPONSE_PERMISSION = {
  response: 'instruction:respond',
  clarification_request: 'instruction:respond',
  clarification_reply: 'instruction:create',
} as const;
const NO_RESPONSES: readonly InstructionStatus[] = ['draft', 'withdrawn', 'completed'];

export async function addResponse(actor: AuthContext, projectId: string, id: string, input: ResponseInput, meta: RequestMeta) {
  const current = await getVisibleOrThrow(actor, projectId, id);
  if (NO_RESPONSES.includes(current.status as InstructionStatus)) {
    throw new ConflictError(`Responses cannot be added while an instruction is ${current.status}`);
  }
  if (!(await can(actor.userId, RESPONSE_PERMISSION[input.kind], { projectId, visibility: current.visibility as Visibility }))) {
    throw new ForbiddenError();
  }
  return withTransaction(async (tx) => {
    const row = await repo.insertResponse({ instructionId: id, projectId, kind: input.kind, body: input.body, authorUserId: actor.userId }, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'instruction.response_added',
      entityType: 'instruction',
      entityId: id,
      projectId,
      newValue: { kind: input.kind },
      requestId: meta.requestId,
    });
    return row;
  });
}

export async function listResponses(actor: AuthContext, projectId: string, id: string) {
  await getVisibleOrThrow(actor, projectId, id);
  return repo.listResponses(id);
}

export async function countInstructionsByVisit(actor: AuthContext, projectId: string) {
  const scope = await viewerScope(actor, projectId);
  return repo.countBySiteVisit(projectId, scope.visibilities, { includeDrafts: scope.includeDrafts });
}
