import type { AuthContext } from '../../shared/types/express-auth.js';
import { getAccessSummary, getVisibleVisibilities } from '../authorization/index.js';
import { projectHasClerkOfWorks } from '../projects/index.js';
import * as repo from './home.repository.js';

/**
 * What waits on a person, by their role on the project. Instructions are in force when issued, so the contractor has nothing to acknowledge; the clerk of works verifies
 * the work on site, at the visits; the project manager verifies and closes what the clerk of works has checked (or finished work directly, when
 * the project has no clerk of works). Whoever writes instructions (the consultants, and the clerk of works) is also waited on for the
 * contractor's questions about instructions they wrote. The client has nothing waiting on them here.
 */
export async function awaitingStatuses(role: string, projectId: string): Promise<string[]> {
  switch (role) {
    case 'contractor_representative':
      // The contractor answers an issued instruction (acknowledge, ask or decline), does the work and reports it done; work sent back returns
      // to them. An instruction they asked about or declined waits on its writer instead (see waitingOn).
      return ['issued', 'acknowledged', 'in_progress', 'reopened'];
    case 'clerk_of_works':
      return ['issued', 'acknowledged', 'reopened', 'submitted_for_verification'];
    case 'project_manager':
      return (await projectHasClerkOfWorks(projectId)) ? ['site_verified'] : ['site_verified', 'issued', 'acknowledged', 'reopened', 'submitted_for_verification'];
    default:
      return [];
  }
}

/** The statuses in which the writer of an instruction (a consultant with the right to close their own) is the one to verify it: always once the clerk of works has checked it, and straight from submitted when the project has no clerk of works. */
export async function closeStatusesFor(projectId: string): Promise<string[]> {
  return (await projectHasClerkOfWorks(projectId)) ? ['site_verified'] : ['site_verified', 'submitted_for_verification'];
}

/** One instruction waiting on a person, and the inspection it was written on (null when it was not written on one). */
export interface WaitingInstruction {
  id: string;
  siteVisitId: string | null;
}

type Membership = Awaited<ReturnType<typeof getAccessSummary>>['memberships'][number];

async function waitingOn(actorId: string, membership: Membership | undefined, projectId: string): Promise<WaitingInstruction[]> {
  if (!membership || !membership.permissions.includes('instruction:view')) return [];
  const visibilities = await getVisibleVisibilities(actorId, 'instruction:view', projectId);
  const statuses = await awaitingStatuses(membership.role, projectId);
  let rows = await repo.listInstructionRows(projectId, statuses, visibilities);
  // What the contractor asked or declined waits on the writer, not on the contractor.
  if (membership.role === 'contractor_representative') {
    const blocked = new Set(await repo.listBlockedOnPleng(projectId, statuses, visibilities));
    rows = rows.filter((row) => !blocked.has(row.id));
  }
  // Finished work on an instruction you wrote waits for you to verify and close it.
  if (membership.permissions.includes('instruction:close_own')) {
    const have = new Set(rows.map((row) => row.id));
    rows.push(...(await repo.listWrittenByRows(projectId, actorId, await closeStatusesFor(projectId), visibilities)).filter((row) => !have.has(row.id)));
  }
  // A question from the contractor on an instruction you wrote waits for your answer.
  if (membership.permissions.includes('instruction:create')) {
    const have = new Set(rows.map((row) => row.id));
    rows.push(...(await repo.listOpenClarificationRows(projectId, actorId, visibilities, statuses)).filter((row) => !have.has(row.id)));
  }
  return rows;
}

/** The instructions of a project that are waiting on this person: the one definition behind every number and mark in the Site Instruction Book. */
export async function waitingInstructions(actor: AuthContext, projectId: string): Promise<WaitingInstruction[]> {
  const access = await getAccessSummary(actor.userId);
  return waitingOn(actor.userId, access.memberships.find((m) => m.projectId === projectId), projectId);
}

/** Suggestions waiting on a person: a decision for the one who decides, an instruction to write for the one it was directed to. */
async function suggestionsWaitingOn(actorId: string, membership: Membership | undefined, projectId: string): Promise<number> {
  if (!membership) return 0;
  const decider = membership.permissions.includes('suggestion:decide');
  if (!decider && !membership.permissions.includes('instruction:create')) return 0;
  const visibilities = await getVisibleVisibilities(actorId, 'suggestion:view', projectId);
  return repo.countSuggestionsWaiting(projectId, actorId, decider, visibilities);
}

/**
 * The first page: the inspections that are open across the person's projects (for the schedule), and, for each project, how many are
 * open and how many instructions are waiting on this person. Only what the person may see is counted.
 */
export async function overview(actor: AuthContext) {
  const access = await getAccessSummary(actor.userId);
  // The main consultant holds the permission system-wide, so sees every project. Everyone else sees the projects they are on.
  const seesEverything = access.systemPermissions.includes('site_visit:view');
  const memberships = access.memberships;
  const inspectionProjects = seesEverything ? await repo.allProjectIds() : memberships.filter((m) => m.permissions.includes('site_visit:view')).map((m) => m.projectId);
  const projectIds = [...new Set([...memberships.map((m) => m.projectId), ...inspectionProjects])];

  const [inspections, counts] = await Promise.all([repo.openInspections(inspectionProjects, 60), repo.openInspectionCounts(inspectionProjects)]);

  const projects = await Promise.all(
    projectIds.map(async (projectId) => {
      const membership = memberships.find((m) => m.projectId === projectId);
      // One number: what the Follow-up page lists under "Waiting on you" (instructions and suggestions).
      const awaitingYou = (await waitingOn(actor.userId, membership, projectId)).length + (await suggestionsWaitingOn(actor.userId, membership, projectId));
      return {
        projectId,
        role: membership?.role ?? null,
        organisationRole: membership?.organisationRole ?? null,
        openInspections: counts.get(projectId) ?? 0,
        awaitingYou,
      };
    }),
  );
  return { projects, inspections };
}
