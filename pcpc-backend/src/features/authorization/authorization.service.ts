import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import {
  evaluateAccess,
  visibleVisibilities,
  type ResourceContext,
  type Visibility,
} from './authorization.policy.js';
import { loadAccessProfile } from './authorization.repository.js';

/** The single entry point for permission decisions (Engineering Rule 2). */
export async function can(
  userId: string,
  permission: string,
  resource: ResourceContext = {},
): Promise<boolean> {
  const profile = await loadAccessProfile(userId);
  return evaluateAccess(profile, permission, resource);
}

export async function assertCan(
  userId: string,
  permission: string,
  resource: ResourceContext = {},
): Promise<void> {
  if (!(await can(userId, permission, resource))) throw new ForbiddenError();
}

export interface AccessSummary {
  systemRoles: string[];
  systemPermissions: string[];
  memberships: { projectId: string; role: string; organisationRole: string; permissions: string[] }[];
}

export async function getAccessSummary(userId: string): Promise<AccessSummary> {
  const profile = await loadAccessProfile(userId);
  return {
    systemRoles: [...profile.systemRoleKeys],
    systemPermissions: [...profile.systemPermissions].sort(),
    memberships: profile.memberships.map((membership) => ({
      projectId: membership.projectId,
      role: membership.roleKey,
      organisationRole: membership.orgRole,
      permissions: [...membership.permissions].sort(),
    })),
  };
}

export async function getVisibleVisibilities(
  userId: string,
  permission: string,
  projectId: string,
): Promise<Visibility[]> {
  const profile = await loadAccessProfile(userId);
  return visibleVisibilities(profile, permission, projectId);
}
