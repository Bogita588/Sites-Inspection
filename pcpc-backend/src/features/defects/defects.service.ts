import { withTransaction } from '../../database/transaction.js';
import type { DefectStatus, Visibility } from '../../shared/constants/database.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { publicRecord } from '../../shared/utils/response-shape.js';
import { requiredPermission } from '../../shared/workflow/state-machine.js';
import { listAuditEntries, recordAudit } from '../audit-logs/index.js';
import { can, getVisibleVisibilities } from '../authorization/index.js';
import { nextReference } from '../reference-counters/index.js';
import * as repo from './defects.repository.js';
import type { CreateDefectInput, LinkInstructionInput, ListQuery, TransitionInput } from './defects.validation.js';
import { DEFECT_WORKFLOW } from './defects.workflow.js';

export interface RequestMeta {
  requestId: string;
}

/** Overdue is computed, never stored (Engineering Rule 1). */
function present(row: repo.DefectRow) {
  const today = new Date().toISOString().slice(0, 10);
  const isOverdue = row.dueDate !== null && row.dueDate < today && row.status !== 'closed';
  return { ...publicRecord(row), isOverdue };
}

async function getVisibleOrThrow(actor: AuthContext, projectId: string, id: string) {
  const row = await repo.findDefect(projectId, id);
  if (!row) throw new NotFoundError('Defect not found');
  const visibilities = await getVisibleVisibilities(actor.userId, 'defect:view', projectId);
  if (!visibilities.includes(row.visibility as Visibility)) throw new NotFoundError('Defect not found');
  return row;
}

export async function createDefect(actor: AuthContext, projectId: string, input: CreateDefectInput, meta: RequestMeta) {
  if (input.siteVisitId && !(await repo.siteVisitExists(projectId, input.siteVisitId))) {
    throw new ValidationError('siteVisitId does not belong to this project');
  }
  if (input.observationId && !(await repo.observationExists(projectId, input.observationId))) {
    throw new ValidationError('observationId does not belong to this project');
  }
  const discipline = input.disciplineKey ? await repo.findDisciplineByKey(input.disciplineKey) : null;
  if (input.disciplineKey && !discipline) throw new ValidationError(`Unknown discipline "${input.disciplineKey}"`);

  return withTransaction(async (tx) => {
    const reference = await nextReference(tx, projectId, 'defect');
    const row = await repo.insertDefect(
      {
        projectId,
        reference,
        title: input.title,
        description: input.description,
        locationText: input.locationText ?? null,
        severity: input.severity,
        dueDate: input.dueDate ?? null,
        siteVisitId: input.siteVisitId ?? null,
        observationId: input.observationId ?? null,
        disciplineId: discipline?.id ?? null,
        visibility: input.visibility,
        identifiedBy: actor.userId,
      },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'defect.created',
      entityType: 'defect',
      entityId: row.id,
      projectId,
      newValue: { reference, status: row.status, severity: row.severity },
      requestId: meta.requestId,
    });
    return present(row);
  });
}

export async function listDefects(actor: AuthContext, projectId: string, query: ListQuery) {
  const visibilities = await getVisibleVisibilities(actor.userId, 'defect:view', projectId);
  const rows = await repo.listDefects(projectId, visibilities, { status: query.status }, { limit: query.limit, offset: query.offset });
  return rows.map(present);
}

export async function getDefect(actor: AuthContext, projectId: string, id: string) {
  const row = await getVisibleOrThrow(actor, projectId, id);
  const visibilities = await getVisibleVisibilities(actor.userId, 'instruction:view', projectId);
  const linkedInstructions = await repo.listLinkedInstructions(id, {
    visibilities,
    includeDrafts: visibilities.includes('internal'),
  });
  return { ...present(row), linkedInstructions };
}

export async function transition(actor: AuthContext, projectId: string, id: string, input: TransitionInput, meta: RequestMeta) {
  const current = await getVisibleOrThrow(actor, projectId, id);
  const from = current.status as DefectStatus;
  const permission = requiredPermission(DEFECT_WORKFLOW, from, input.to);
  if (!permission) throw new ConflictError(`A defect cannot move from ${from} to ${input.to}`);
  if (!(await can(actor.userId, permission, { projectId, visibility: current.visibility as Visibility }))) {
    throw new ForbiddenError();
  }

  const assigning = input.to === 'assigned';
  const organisationId = input.assignedProjectOrganisationId ?? current.assignedProjectOrganisationId;
  if (assigning && !organisationId) {
    throw new ValidationError('assignedProjectOrganisationId is required to assign a defect');
  }
  if (input.assignedProjectOrganisationId && !(await repo.projectOrganisationInProject(projectId, input.assignedProjectOrganisationId))) {
    throw new ValidationError('assignedProjectOrganisationId does not belong to this project');
  }
  if (input.assignedToUserId && !(await repo.isActiveMember(projectId, input.assignedToUserId))) {
    throw new ValidationError('assignedToUserId must be an active member of the project');
  }

  return withTransaction(async (tx) => {
    const row = await repo.transitionDefect(
      projectId,
      id,
      from,
      input.to,
      assigning
        ? {
            assignedProjectOrganisationId: organisationId ?? null,
            ...(input.assignedToUserId ? { assignedToUserId: input.assignedToUserId } : {}),
            ...(input.dueDate ? { dueDate: input.dueDate } : {}),
          }
        : {},
      tx,
    );
    if (!row) throw new ConflictError('The defect was changed by someone else. Reload and try again.');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: `defect.${input.to}`,
      entityType: 'defect',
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

/**
 * Links a defect to an instruction. Linking never changes either record's status:
 * closing one does not close the other (Business Rules 5 and 6).
 */
export async function linkInstruction(actor: AuthContext, projectId: string, id: string, input: LinkInstructionInput, meta: RequestMeta) {
  await getVisibleOrThrow(actor, projectId, id);
  if (!(await repo.findInstructionForLink(projectId, input.instructionId))) {
    throw new ValidationError('instructionId does not belong to this project');
  }
  return withTransaction(async (tx) => {
    const created = await repo.insertLink({ defectId: id, instructionId: input.instructionId, createdBy: actor.userId }, tx);
    if (!created) throw new ConflictError('This defect is already linked to that instruction');
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'defect.instruction_linked',
      entityType: 'defect',
      entityId: id,
      projectId,
      newValue: { instructionId: input.instructionId },
      requestId: meta.requestId,
    });
    return { defectId: id, instructionId: input.instructionId };
  });
}

export async function getHistory(actor: AuthContext, projectId: string, id: string) {
  await getVisibleOrThrow(actor, projectId, id);
  const page = await listAuditEntries({ projectId, entity: { type: 'defect', id } }, { limit: 200, offset: 0 });
  return [...page.items].reverse().map((entry) => ({
    at: entry.occurredAt,
    action: entry.action,
    actorUserId: entry.actorUserId,
    from: (entry.previousValue as { status?: string } | null)?.status ?? null,
    to: (entry.newValue as { status?: string } | null)?.status ?? null,
    comment: entry.reason,
  }));
}
