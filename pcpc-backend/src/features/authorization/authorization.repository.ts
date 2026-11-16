import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { permissions, rolePermissions, roles, userSystemRoles } from '../../database/schema/access-control.js';
import { projectMembers, projectOrganisations, projects } from '../../database/schema/projects.js';
import type { ProjectOrganisationRole } from '../../shared/constants/database.js';
import type { AccessProfile, MembershipAccess } from './authorization.policy.js';

export async function loadAccessProfile(
  userId: string,
  executor: DbExecutor = db,
): Promise<AccessProfile> {
  const systemRows = await executor
    .select({ roleKey: roles.key, permissionKey: permissions.key })
    .from(userSystemRoles)
    .innerJoin(roles, eq(roles.id, userSystemRoles.roleId))
    .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
    .leftJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(and(eq(userSystemRoles.userId, userId), isNull(roles.deletedAt)));

  const memberRows = await executor
    .select({
      projectId: projectMembers.projectId,
      roleKey: roles.key,
      orgRole: projectOrganisations.projectRole,
      disciplineId: projectMembers.disciplineId,
      permissionKey: permissions.key,
    })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .innerJoin(projectOrganisations, eq(projectOrganisations.id, projectMembers.projectOrganisationId))
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
    .leftJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(
      and(
        eq(projectMembers.userId, userId),
        eq(projectMembers.status, 'active'),
        isNull(projectMembers.deletedAt),
        isNull(roles.deletedAt),
        isNull(projectOrganisations.deletedAt),
        isNull(projects.deletedAt),
      ),
    );

  const systemRoleKeys = new Set<string>();
  const systemPermissions = new Set<string>();
  for (const row of systemRows) {
    systemRoleKeys.add(row.roleKey);
    if (row.permissionKey) systemPermissions.add(row.permissionKey);
  }

  const memberships = new Map<string, { access: MembershipAccess; permissions: Set<string> }>();
  for (const row of memberRows) {
    const mapKey = `${row.projectId}:${row.roleKey}:${row.orgRole}`;
    let entry = memberships.get(mapKey);
    if (!entry) {
      const permissionSet = new Set<string>();
      entry = {
        permissions: permissionSet,
        access: {
          projectId: row.projectId,
          roleKey: row.roleKey,
          orgRole: row.orgRole as ProjectOrganisationRole,
          disciplineId: row.disciplineId ?? null,
          permissions: permissionSet,
        },
      };
      memberships.set(mapKey, entry);
    }
    if (row.permissionKey) entry.permissions.add(row.permissionKey);
  }

  return {
    systemRoleKeys: [...systemRoleKeys],
    systemPermissions,
    memberships: [...memberships.values()].map((entry) => entry.access),
  };
}
