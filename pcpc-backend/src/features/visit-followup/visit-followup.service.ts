import { withTransaction } from '../../database/transaction.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { recordAudit } from '../audit-logs/index.js';
import { can, getVisibleVisibilities } from '../authorization/index.js';
import { projectHasClerkOfWorks } from '../projects/index.js';
import { transitionInstruction } from '../site-instructions/index.js';
import * as repo from './visit-followup.repository.js';
import type { SaveLineInput } from './visit-followup.validation.js';

export interface RequestMeta {
  requestId: string;
}

const STATUS_WORDS: Record<string, string> = { done: 'Done', partly: 'Partly done', not_started: 'Not started', blocked: 'Blocked' };

/** Who may fill the form right now: the clerk of works; or, when the project has none, the contractor's representative (marked as reported by them). */
async function fillerRole(actor: AuthContext, projectId: string): Promise<'clerk_of_works' | 'contractor' | null> {
  if (await can(actor.userId, 'instruction:verify_site', { projectId })) return 'clerk_of_works';
  if (!(await projectHasClerkOfWorks(projectId)) && (await can(actor.userId, 'instruction:respond', { projectId }))) return 'contractor';
  return null;
}

/**
 * The follow-up form of a visit. While the visit is open, one row per earlier instruction that is still open, each with the line if it
 * has been filled. Once the visit is closed, the lines as they were: that is the visit's report.
 */
export async function getFollowup(actor: AuthContext, projectId: string, visitId: string) {
  const visit = await repo.findVisit(projectId, visitId);
  if (!visit) throw new NotFoundError('Inspection not found');
  const visibilities = await getVisibleVisibilities(actor.userId, 'instruction:view', projectId);
  const open = visit.status === 'open';
  const [instructions, lines, role] = await Promise.all([
    open ? repo.openInstructions(projectId, visitId, visibilities) : repo.reportInstructions(projectId, visitId, visibilities),
    repo.listLines(visitId),
    open ? fillerRole(actor, projectId) : Promise.resolve(null),
  ]);
  const byInstruction = new Map(lines.map((line) => [line.instructionId, line]));
  return {
    visitStatus: visit.status,
    canFill: open && role !== null,
    fillerRole: role,
    rows: instructions.map((instruction) => {
      const line = byInstruction.get(instruction.id);
      return { instruction, line: line ? { status: line.status, note: line.note, filledByName: line.filledByName, reportedByContractor: line.reportedByContractor, updatedAt: line.updatedAt } : null };
    }),
  };
}

/** Instructions of this visit's form that still have no line: what stops the visit from closing. */
export async function unfilledReferences(projectId: string, visitId: string, executor?: Parameters<typeof repo.openInstructions>[3]): Promise<string[]> {
  const [open, lines] = await Promise.all([repo.openInstructions(projectId, visitId, null, executor), repo.listLines(visitId, executor)]);
  const filled = new Set(lines.map((line) => line.instructionId));
  return open.filter((instruction) => !filled.has(instruction.id)).map((instruction) => instruction.reference);
}

/**
 * Records how one earlier instruction stands. A clerk of works saying "done" verifies it on site (the same rules: their own photograph
 * attached, and what they checked); a contractor representative saying "done" only reports it, to be confirmed at a later visit.
 */
export async function saveLine(actor: AuthContext, projectId: string, visitId: string, instructionId: string, input: SaveLineInput, meta: RequestMeta) {
  const visit = await repo.findVisit(projectId, visitId);
  if (!visit) throw new NotFoundError('Inspection not found');
  if (visit.status !== 'open') throw new ConflictError('This inspection is closed, so its follow-up report can no longer be changed.');
  const role = await fillerRole(actor, projectId);
  if (!role) throw new ForbiddenError('Only the clerk of works fills in the follow-up (or the contractor, when the project has no clerk of works).');

  const visibilities = await getVisibleVisibilities(actor.userId, 'instruction:view', projectId);
  const open = await repo.openInstructions(projectId, visitId, visibilities);
  const instruction = open.find((entry) => entry.id === instructionId);
  if (!instruction) throw new NotFoundError('That instruction is not waiting for a follow-up at this inspection');

  return withTransaction(async (tx) => {
    const verifies = role === 'clerk_of_works' && input.status === 'done' && instruction.status !== 'site_verified';
    // The clerk of works saying "done" is the site verification itself, so it carries the same rules (evidence, and what was checked).
    if (verifies) await transitionInstruction(actor, projectId, instructionId, { to: 'site_verified', comment: input.note }, meta, tx);
    const line = await repo.upsertLine(
      { projectId, siteVisitId: visitId, instructionId, status: input.status, note: input.note, filledBy: actor.userId, reportedByContractor: role === 'contractor' },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'instruction.followup_recorded',
      entityType: 'instruction',
      entityId: instructionId,
      projectId,
      newValue: { status: input.status, visit: visit.reference, siteVisitId: visitId, reportedByContractor: role === 'contractor' },
      reason: `${STATUS_WORDS[input.status]}: ${input.note}`,
      requestId: meta.requestId,
    });
    return { status: line.status, note: line.note, reportedByContractor: line.reportedByContractor, verified: verifies };
  });
}
