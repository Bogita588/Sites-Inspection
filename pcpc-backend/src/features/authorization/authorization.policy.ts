import type { ProjectOrganisationRole } from '../../shared/constants/database.js';

export type Visibility = 'internal' | 'contractor' | 'client';

export interface MembershipAccess {
  projectId: string;
  roleKey: string;
  orgRole: ProjectOrganisationRole;
  permissions: ReadonlySet<string>;
}

export interface AccessProfile {
  systemRoleKeys: readonly string[];
  systemPermissions: ReadonlySet<string>;
  memberships: readonly MembershipAccess[];
}

export interface ResourceContext {
  projectId?: string | undefined;
  visibility?: Visibility | undefined;
}

// Which record visibilities each organisation type on a project may see.
const VISIBLE_TO: Record<ProjectOrganisationRole, readonly Visibility[]> = {
  consultant: ['internal', 'contractor', 'client'],
  contractor: ['contractor'],
  client: ['client'],
};

/**
 * Pure permission decision. No database access, so it is cheap to test.
 * - System permissions (for example ICT admin) apply everywhere they are granted.
 * - Project permissions require an active membership on that project whose role
 *   grants the permission, and whose organisation type may see the record.
 */
export function evaluateAccess(
  profile: AccessProfile,
  permission: string,
  resource: ResourceContext = {},
): boolean {
  if (profile.systemPermissions.has(permission)) return true;

  const { projectId, visibility } = resource;
  if (!projectId) return false;

  return profile.memberships.some(
    (membership) =>
      membership.projectId === projectId &&
      membership.permissions.has(permission) &&
      (visibility === undefined || VISIBLE_TO[membership.orgRole].includes(visibility)),
  );
}
