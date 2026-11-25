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
      // Nothing waits on the contractor to press: the work is checked on site. Their questions and replies are answered by others.
      // ('in_progress' is the old step, kept only for rows that were already there.)
      return ['in_progress'];
    case 'clerk_of_works':
      return ['issued', 'acknowledged', 'reopened', 'submitted_for_verification'];
    case 'project_manager':
      return (await projectHasClerkOfWorks(projectId)) ? ['site_verified'] : ['site_verified', 'issued', 'acknowledged', 'reopened', 'submitted_for_verification'];
    default:
      return [];
  }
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
  const rows = await repo.listInstructionRows(projectId, statuses, visibilities);
  // A question from the contractor on an instruction you wrote waits for your answer.
  if (membership.permissions.includes('instruction:create')) rows.push(...(await repo.listOpenClarificationRows(projectId, actorId, visibilities, statuses)));
  return rows;
}

/** The instructions of a project that are waiting on this person: the one definition behind every number and mark in the Site Instruction Book. */
export async function waitingInstructions(actor: AuthContext, projectId: string): Promise<WaitingInstruction[]> {
  const access = await getAccessSummary(actor.userId);
  return waitingOn(actor.userId, access.memberships.find((m) => m.projectId === projectId), projectId);
}

/** Suggestions waiting for a decision, counted for the person who may decide them. */
async function suggestionsWaitingOn(actorId: string, membership: Membership | undefined, projectId: string): Promise<number> {
  if (!membership || !membership.permissions.includes('suggestion:decide')) return 0;
  const visibilities = await getVisibleVisibilities(actorId, 'suggestion:view', projectId);
  return repo.countSubmittedSuggestions(projectId, visibilities);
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
