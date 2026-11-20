import type { ProjectOrganisationRole } from '../../shared/constants/database.js';

export type Visibility = 'internal' | 'contractor' | 'client' | 'all_parties';

export interface MembershipAccess {
  projectId: string;
  roleKey: string;
  orgRole: ProjectOrganisationRole;
  /** The discipline the person carries on this project (set when they were added), if any. */
  disciplineId?: string | null;
  permissions: ReadonlySet<string>;
}

export interface AccessProfile {
  systemRoleKeys: readonly string[];
  systemPermissions: ReadonlySet<string>;
  memberships: readonly MembershipAccess[];
}

// Permissions that are not about one project, but that a project ROLE may still grant: a project manager looks people up to add them
// and may register an organisation. They are granted when ANY active membership carries the permission. Creating a project is
// deliberately NOT here: it comes only from a platform role (ICT administrator, Project Lead).
const GRANTED_BY_ANY_MEMBERSHIP: ReadonlySet<string> = new Set(['user:view', 'organisation:create']);

export interface ResourceContext {
  projectId?: string | undefined;
  visibility?: Visibility | undefined;
}

// Which record visibilities each organisation type on a project may see.
const VISIBLE_TO: Record<ProjectOrganisationRole, readonly Visibility[]> = {
  consultant: ['internal', 'contractor', 'client', 'all_parties'],
  contractor: ['contractor', 'all_parties'],
  client: ['client', 'all_parties'],
  // A beneficiary is on the client's side of the record: it reads what is shared with the client.
  beneficiary: ['client', 'all_parties'],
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
  if (!projectId) {
    return GRANTED_BY_ANY_MEMBERSHIP.has(permission) && profile.memberships.some((membership) => membership.permissions.has(permission));
  }

  return profile.memberships.some(
    (membership) =>
      membership.projectId === projectId &&
      membership.permissions.has(permission) &&
      (visibility === undefined || VISIBLE_TO[membership.orgRole].includes(visibility)),
  );
}

const ALL_VISIBILITIES: readonly Visibility[] = ['internal', 'contractor', 'client', 'all_parties'];

/**
 * Which record visibilities the user may see on a project for a permission.
 * Lists filter with this. Drafts are an extra rule applied by the feature.
 */
export function visibleVisibilities(
  profile: AccessProfile,
  permission: string,
  projectId: string,
): Visibility[] {
  if (profile.systemPermissions.has(permission)) return [...ALL_VISIBILITIES];
  const result = new Set<Visibility>();
  for (const membership of profile.memberships) {
    if (membership.projectId !== projectId || !membership.permissions.has(permission)) continue;
    for (const visibility of VISIBLE_TO[membership.orgRole]) result.add(visibility);
  }
  return [...result];
}
