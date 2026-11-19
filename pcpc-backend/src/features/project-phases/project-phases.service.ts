import { withTransaction } from '../../database/transaction.js';
import type { ProjectLifecyclePhase } from '../../shared/constants/database.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { recordAudit } from '../audit-logs/index.js';
import { can, getAccessSummary } from '../authorization/index.js';
import { notifyProject } from '../notifications/index.js';
import * as repo from './project-phases.repository.js';
import type { ChangePhaseInput } from './project-phases.validation.js';

export interface RequestMeta {
  requestId: string;
}

const PHASE_LABEL: Record<ProjectLifecyclePhase, string> = {
  design_stage: 'Design Stage',
  dr_submitted: 'DR Submitted',
  tendering: 'Tendering',
  pending_ter: 'Pending TER',
  re_tendering: 'Re-Tendering',
  pending_ter_approval: 'Pending TER Approval',
  in_progress: 'In Progress',
  completed: 'Completed',
  closed: 'Closed',
  on_hold: 'On Hold',
};

/** Today's date where PLENG works (Kenya), as YYYY-MM-DD. */
const todayInNairobi = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(new Date());

/**
 * Moves a project to another phase. The project manager, the Project Lead and the ICT administrator may (the route requires
 * project:update_phase). Phases are not a sequence, so any phase may follow any other, with three rules:
 * the new phase cannot begin in the future or before the current one began; a note is required to put a project On Hold or to
 * reopen a closed one; and only the ICT administrator and the Project Lead may reopen a closed project.
 * The phase, its history line, the audit entry and the notifications are one transaction.
 */
export async function changePhase(actor: AuthContext, projectId: string, input: ChangePhaseInput, meta: RequestMeta) {
  const project = await repo.findProject(projectId);
  if (!project) throw new NotFoundError('Project not found');
  const from = project.lifecyclePhase as ProjectLifecyclePhase;
  if (input.toPhase === from) throw new ConflictError(`The project is already in ${PHASE_LABEL[from]}`);

  const reopening = from === 'closed';
  if (reopening && !(await can(actor.userId, 'project:edit'))) {
    throw new ForbiddenError('Only the ICT administrator or the Project Lead can reopen a closed project');
  }
  const note = input.note?.trim() || null;
  if ((reopening || input.toPhase === 'on_hold') && !note) {
    throw new ValidationError(reopening ? 'Say why the project is being reopened' : 'Say why the project is being put on hold');
  }

  const today = todayInNairobi();
  const effectiveDate = input.effectiveDate ?? today;
  if (effectiveDate > today) throw new ValidationError('The new phase cannot begin in the future');
  const current = await repo.latestEntry(projectId);
  if (current && effectiveDate < current.effectiveDate) {
    throw new ValidationError(`The new phase cannot begin before the current one did (${current.effectiveDate})`);
  }

  return withTransaction(async (tx) => {
    const row = await repo.setPhase(projectId, input.expectedVersion, input.toPhase, tx);
    if (!row) throw new ConflictError('The project was changed by someone else. Reload and try again.');
    await repo.insertEntry({ projectId, fromPhase: from, toPhase: input.toPhase, effectiveDate, note, changedBy: actor.userId }, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'project.phase_changed',
      entityType: 'project',
      entityId: projectId,
      projectId,
      previousValue: { lifecyclePhase: from },
      newValue: { lifecyclePhase: input.toPhase, effectiveDate },
      reason: note,
      requestId: meta.requestId,
    });
    await notifyProject(tx, {
      event: 'project.phase_changed',
      actorUserId: actor.userId,
      projectId,
      title: `${project.reference}: now ${PHASE_LABEL[input.toPhase]}`,
      body: `${project.name} moved from ${PHASE_LABEL[from]} to ${PHASE_LABEL[input.toPhase]}.${note ? ` ${note}` : ''}`,
    });
    return { id: row.id, lifecyclePhase: row.lifecyclePhase, version: row.version, effectiveDate };
  });
}

/** The phase history is PLENG's: the platform roles and PLENG's consultants on the project. Contractors and clients see the current phase only. */
export async function listHistory(actor: AuthContext, projectId: string) {
  if (!(await repo.findProject(projectId))) throw new NotFoundError('Project not found');
  const viewer = await getAccessSummary(actor.userId);
  const isPleng =
    viewer.systemPermissions.includes('project:view') ||
    viewer.memberships.some((membership) => membership.projectId === projectId && membership.organisationRole === 'consultant');
  if (!isPleng) throw new ForbiddenError('The phase history is for PLENG only');
  return repo.listEntries(projectId);
}
