import type { AuthContext } from '../../shared/types/express-auth.js';
import { getAccessSummary, getVisibleVisibilities } from '../authorization/index.js';
import { projectHasClerkOfWorks } from '../projects/index.js';
import * as repo from './home.repository.js';

/**
 * What waits on a person, by their role on the project. The contractor acts on instructions issued to them; the clerk of works verifies
 * finished work on site; the project manager verifies and closes what the clerk of works has checked (or finished work directly, when
 * the project has no clerk of works). Whoever writes instructions (the consultants, and the clerk of works) is also waited on for the
 * contractor's questions about instructions they wrote. The client has nothing waiting on them here.
 */
export async function awaitingStatuses(role: string, projectId: string): Promise<string[]> {
  switch (role) {
    case 'contractor_representative':
      return ['issued', 'acknowledged', 'in_progress', 'reopened'];
    case 'clerk_of_works':
      return ['submitted_for_verification'];
    case 'project_manager':
      return (await projectHasClerkOfWorks(projectId)) ? ['site_verified'] : ['site_verified', 'submitted_for_verification'];
    default:
      return [];
  }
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
      let awaitingYou = 0;
      if (membership && membership.permissions.includes('instruction:view')) {
        const visibilities = await getVisibleVisibilities(actor.userId, 'instruction:view', projectId);
        const statuses = await awaitingStatuses(membership.role, projectId);
        awaitingYou = await repo.countInstructions(projectId, statuses, visibilities);
        // A question from the contractor on an instruction you wrote waits for your answer.
        if (membership.permissions.includes('instruction:create')) awaitingYou += await repo.countOpenClarifications(projectId, actor.userId, visibilities, statuses);
      }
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
