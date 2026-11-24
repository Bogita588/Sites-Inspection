import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { roles, userSystemRoles } from '../../database/schema/access-control.js';
import { disciplines } from '../../database/schema/disciplines.js';
import { organisations } from '../../database/schema/organisations.js';
import { projectMembers, projectOrganisations, projects } from '../../database/schema/projects.js';
import { users } from '../../database/schema/users.js';

// password_hash is never selected here. Only a yes/no flag.
const columns = {
  id: users.id,
  organisationId: users.organisationId,
  organisationName: organisations.name,
  email: users.email,
  fullName: users.fullName,
  phone: users.phone,
  jobTitle: users.jobTitle,
  primaryDisciplineId: users.primaryDisciplineId,
  usualRoleKey: users.usualRoleKey,
  status: users.status,
  hasPassword: sql<boolean>`${users.passwordHash} IS NOT NULL`,
  lastLoginAt: users.lastLoginAt,
  lockedUntil: users.lockedUntil,
  createdAt: users.createdAt,
};

export async function insertUser(
  values: { organisationId: string; email: string; fullName: string; phone: string | null; jobTitle: string | null; primaryDisciplineId: string | null; usualRoleKey: string | null },
  executor: DbExecutor = db,
): Promise<string> {
  const [row] = await executor.insert(users).values({ ...values, status: 'invited' }).returning({ id: users.id });
  if (!row) throw new Error('User insert returned no row');
  return row.id;
}

export async function findUser(id: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select(columns)
    .from(users)
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .where(and(eq(users.id, id), isNull(users.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listUsers(
  filter: { organisationId?: string | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
) {
  return executor
    .select(columns)
    .from(users)
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .where(and(isNull(users.deletedAt), filter.organisationId ? eq(users.organisationId, filter.organisationId) : undefined))
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(page.limit)
    .offset(page.offset);
}

export async function setStatus(id: string, status: 'active' | 'disabled', executor: DbExecutor = db): Promise<void> {
  await executor
    .update(users)
    .set({ status, updatedAt: new Date(), version: sql`${users.version} + 1` })
    .where(eq(users.id, id));
}

export async function organisationExists(id: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: organisations.id })
    .from(organisations)
    .where(and(eq(organisations.id, id), isNull(organisations.deletedAt), eq(organisations.isActive, true)))
    .limit(1);
  return Boolean(row);
}

export async function findDisciplineByKey(key: string, executor: DbExecutor = db) {
  const [row] = await executor.select({ id: disciplines.id }).from(disciplines).where(eq(disciplines.key, key)).limit(1);
  return row ?? null;
}

export async function updateUser(
  id: string,
  patch: { fullName?: string; email?: string; phone?: string | null; jobTitle?: string | null; primaryDisciplineId?: string | null; usualRoleKey?: string | null; organisationId?: string },
  executor: DbExecutor = db,
): Promise<void> {
  await executor
    .update(users)
    .set({ ...patch, updatedAt: new Date(), version: sql`${users.version} + 1` })
    .where(eq(users.id, id));
}

export async function countActiveMemberships(userId: string, executor: DbExecutor = db): Promise<number> {
  const [row] = await executor
    .select({ n: sql<number>`count(*)::int` })
    .from(projectMembers)
    .where(and(eq(projectMembers.userId, userId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt)));
  return row?.n ?? 0;
}

export async function systemRolesFor(userIds: string[], executor: DbExecutor = db): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (userIds.length === 0) return map;
  const rows = await executor
    .select({ userId: userSystemRoles.userId, key: roles.key })
    .from(userSystemRoles)
    .innerJoin(roles, eq(roles.id, userSystemRoles.roleId))
    .where(and(inArray(userSystemRoles.userId, userIds), isNull(roles.deletedAt)));
  for (const r of rows) map.set(r.userId, [...(map.get(r.userId) ?? []), r.key]);
  return map;
}

export async function findSystemRoleId(key: string, executor: DbExecutor = db): Promise<string | null> {
  const [row] = await executor
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.key, key), eq(roles.scope, 'system'), isNull(roles.deletedAt)))
    .limit(1);
  return row?.id ?? null;
}

export async function grantSystemRole(userId: string, roleId: string, grantedBy: string, executor: DbExecutor = db): Promise<boolean> {
  const rows = await executor
    .insert(userSystemRoles)
    .values({ userId, roleId, grantedBy })
    .onConflictDoNothing()
    .returning({ userId: userSystemRoles.userId });
  return rows.length > 0;
}

export async function revokeSystemRole(userId: string, roleId: string, executor: DbExecutor = db): Promise<boolean> {
  const rows = await executor
    .delete(userSystemRoles)
    .where(and(eq(userSystemRoles.userId, userId), eq(userSystemRoles.roleId, roleId)))
    .returning({ userId: userSystemRoles.userId });
  return rows.length > 0;
}

/** Active, not-deleted people who hold the system role. Used to protect the last administrator. */
export async function countActiveHolders(roleId: string, executor: DbExecutor = db): Promise<number> {
  const [row] = await executor
    .select({ n: sql<number>`count(*)::int` })
    .from(userSystemRoles)
    .innerJoin(users, eq(users.id, userSystemRoles.userId))
    .where(and(eq(userSystemRoles.roleId, roleId), eq(users.status, 'active'), isNull(users.deletedAt)));
  return row?.n ?? 0;
}

export async function listMemberships(userId: string, executor: DbExecutor = db) {
  return executor
    .select({
      projectId: projects.id,
      projectReference: projects.reference,
      projectName: projects.name,
      roleKey: roles.key,
      roleName: roles.name,
      organisationRole: projectOrganisations.projectRole,
    })
    .from(projectMembers)
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .innerJoin(projectOrganisations, eq(projectOrganisations.id, projectMembers.projectOrganisationId))
    .where(and(eq(projectMembers.userId, userId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt), isNull(projects.deletedAt)))
    .orderBy(projects.name);
}
