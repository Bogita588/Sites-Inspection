import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { roles } from '../../database/schema/access-control.js';
import { disciplines } from '../../database/schema/disciplines.js';
import { organisations } from '../../database/schema/organisations.js';
import { projectMembers, projectOrganisations, projectPhaseHistory, projectSlugHistory, projects } from '../../database/schema/projects.js';
import { users } from '../../database/schema/users.js';

export type ProjectRow = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;

/** Whether a Project ID is already used (the ID is stored in capitals, so this is not case-sensitive). */
export async function referenceTaken(reference: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor.select({ id: projects.id }).from(projects).where(eq(projects.reference, reference.toUpperCase())).limit(1);
  return Boolean(row);
}

/** Gives an existing member a different role on the project (used when the project manager is changed). */
export async function setMemberRole(memberId: string, roleId: string, executor: DbExecutor = db): Promise<void> {
  await executor.update(projectMembers).set({ roleId, updatedAt: new Date() }).where(eq(projectMembers.id, memberId));
}

export async function insertProject(values: NewProject, executor: DbExecutor = db): Promise<ProjectRow> {
  const [row] = await executor.insert(projects).values(values).returning();
  if (!row) throw new Error('Project insert returned no row');
  return row;
}

/** The first line of a project's phase history: the phase it was created in. */
export async function insertFirstPhase(values: { projectId: string; toPhase: string; effectiveDate: string; changedBy: string }, executor: DbExecutor = db): Promise<void> {
  await executor.insert(projectPhaseHistory).values({ ...values, fromPhase: null });
}

export async function findProjectById(id: string, executor: DbExecutor = db): Promise<ProjectRow | null> {
  const [row] = await executor
    .select()
    .from(projects)
    .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listAllProjects(executor: DbExecutor = db): Promise<ProjectRow[]> {
  return executor.select().from(projects).where(isNull(projects.deletedAt)).orderBy(desc(projects.createdAt));
}

export async function listProjectsForMember(userId: string, executor: DbExecutor = db): Promise<ProjectRow[]> {
  const memberships = await executor
    .selectDistinct({ projectId: projectMembers.projectId })
    .from(projectMembers)
    .where(
      and(
        eq(projectMembers.userId, userId),
        eq(projectMembers.status, 'active'),
        isNull(projectMembers.deletedAt),
      ),
    );
  const ids = memberships.map((row) => row.projectId);
  if (ids.length === 0) return [];
  return executor
    .select()
    .from(projects)
    .where(and(inArray(projects.id, ids), isNull(projects.deletedAt)))
    .orderBy(desc(projects.createdAt));
}

export async function findOrganisation(id: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select({ id: organisations.id, name: organisations.name, type: organisations.type })
    .from(organisations)
    .where(and(eq(organisations.id, id), isNull(organisations.deletedAt), eq(organisations.isActive, true)))
    .limit(1);
  return row ?? null;
}

export async function insertProjectOrganisation(
  values: { projectId: string; organisationId: string; projectRole: string },
  executor: DbExecutor = db,
) {
  const [row] = await executor.insert(projectOrganisations).values(values).onConflictDoNothing().returning();
  return row ?? null;
}

export async function findProjectOrganisation(id: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select()
    .from(projectOrganisations)
    .where(and(eq(projectOrganisations.id, id), isNull(projectOrganisations.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listProjectOrganisations(projectId: string, executor: DbExecutor = db) {
  return executor
    .select({
      id: projectOrganisations.id,
      organisationId: projectOrganisations.organisationId,
      organisationName: organisations.name,
      organisationType: organisations.type,
      projectRole: projectOrganisations.projectRole,
    })
    .from(projectOrganisations)
    .innerJoin(organisations, eq(organisations.id, projectOrganisations.organisationId))
    .where(and(eq(projectOrganisations.projectId, projectId), isNull(projectOrganisations.deletedAt)));
}

export async function findUserOrganisation(userId: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select({ id: users.id, fullName: users.fullName, status: users.status, primaryDisciplineId: users.primaryDisciplineId, organisationId: users.organisationId, organisationName: organisations.name, organisationType: organisations.type })
    .from(users)
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function findProjectRoleByKey(key: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.key, key), eq(roles.scope, 'project'), isNull(roles.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function findDisciplineByKey(key: string, executor: DbExecutor = db) {
  const [row] = await executor.select({ id: disciplines.id, isActive: disciplines.isActive }).from(disciplines).where(eq(disciplines.key, key)).limit(1);
  return row ?? null;
}

/** Whether the project has a clerk of works on it now. Without one, the project manager verifies completed work directly. */
export async function hasActiveClerkOfWorks(projectId: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: projectMembers.id })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), eq(roles.key, 'clerk_of_works'), isNull(projectMembers.deletedAt)))
    .limit(1);
  return Boolean(row);
}

export async function insertMember(
  values: {
    projectId: string;
    userId: string;
    roleId: string;
    projectOrganisationId: string;
    disciplineId: string | null;
  },
  executor: DbExecutor = db,
) {
  const [row] = await executor.insert(projectMembers).values(values).onConflictDoNothing().returning();
  return row ?? null;
}

export async function listMembers(projectId: string, executor: DbExecutor = db) {
  return executor
    .select({
      id: projectMembers.id,
      userId: projectMembers.userId,
      fullName: users.fullName,
      jobTitle: users.jobTitle,
      email: users.email,
      role: roles.key,
      organisationName: organisations.name,
      organisationRole: projectOrganisations.projectRole,
      status: projectMembers.status,
      emailDelivery: projectMembers.emailDelivery,
      /** The person has not yet accepted their invitation (set their password). */
      invitationPending: sql<boolean>`${users.status} = 'invited'`,
    })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .innerJoin(projectOrganisations, eq(projectOrganisations.id, projectMembers.projectOrganisationId))
    .innerJoin(organisations, eq(organisations.id, projectOrganisations.organisationId))
    .where(and(eq(projectMembers.projectId, projectId), isNull(projectMembers.deletedAt)));
}

export async function findMember(projectId: string, memberId: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select()
    .from(projectMembers)
    .where(and(eq(projectMembers.id, memberId), eq(projectMembers.projectId, projectId), isNull(projectMembers.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** A membership with the person's account state, for renewing an invitation. */
export async function findMemberAccount(projectId: string, memberId: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select({ userId: users.id, email: users.email, fullName: users.fullName, userStatus: users.status, memberStatus: projectMembers.status, roleKey: roles.key })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .where(and(eq(projectMembers.id, memberId), eq(projectMembers.projectId, projectId), isNull(projectMembers.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function roleKeyOf(roleId: string, executor: DbExecutor = db): Promise<string | null> {
  const [row] = await executor.select({ key: roles.key }).from(roles).where(eq(roles.id, roleId)).limit(1);
  return row?.key ?? null;
}

/** How an outside representative is reached about instructions: their own email and link, or only copied on a colleague's. */
export async function setEmailDelivery(projectId: string, memberId: string, mode: string, executor: DbExecutor = db) {
  const [row] = await executor
    .update(projectMembers)
    .set({ emailDelivery: mode, updatedAt: new Date(), version: sql`${projectMembers.version} + 1` })
    .where(and(eq(projectMembers.id, memberId), eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt)))
    .returning();
  return row ?? null;
}

/** Compare-and-set: only an active membership can be ended. The row is kept as history. */
export async function endMember(projectId: string, memberId: string, executor: DbExecutor = db) {
  const [row] = await executor
    .update(projectMembers)
    .set({ status: 'ended', endedAt: new Date(), updatedAt: new Date(), version: sql`${projectMembers.version} + 1` })
    .where(and(eq(projectMembers.id, memberId), eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active')))
    .returning();
  return row ?? null;
}

/** A person's role and discipline on a project, for labelling where a note came from. Null when they are not a member. */
export async function findMemberSource(projectId: string, userId: string, executor: DbExecutor = db): Promise<{ roleKey: string; disciplineKey: string | null } | null> {
  const [row] = await executor
    .select({ roleKey: roles.key, disciplineKey: disciplines.key })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .leftJoin(disciplines, eq(disciplines.id, projectMembers.disciplineId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** Compare-and-set on the version. Null means someone else changed the project first. */
export async function updateProject(id: string, expectedVersion: number, changes: Partial<NewProject>, executor: DbExecutor = db): Promise<ProjectRow | null> {
  const [row] = await executor
    .update(projects)
    .set({ ...changes, updatedAt: new Date(), version: sql`${projects.version} + 1` })
    .where(and(eq(projects.id, id), eq(projects.version, expectedVersion), isNull(projects.deletedAt)))
    .returning();
  return row ?? null;
}

/** The members who are currently a project's project manager. A project must always keep at least one. */
export async function activeManagerMemberIds(projectId: string, executor: DbExecutor = db): Promise<string[]> {
  const rows = await executor
    .select({ id: projectMembers.id })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), eq(roles.key, 'project_manager'), isNull(projectMembers.deletedAt)));
  return rows.map((row) => row.id);
}

/** Whether an address is in use by another project, now or in the past. A project's own addresses never count against it. */
export async function slugTaken(slug: string, exceptProjectId: string | null, executor: DbExecutor = db): Promise<boolean> {
  const [current] = await executor.select({ id: projects.id }).from(projects).where(and(eq(projects.slug, slug), exceptProjectId ? sql`${projects.id} <> ${exceptProjectId}` : undefined)).limit(1);
  if (current) return true;
  const [past] = await executor
    .select({ id: projectSlugHistory.projectId })
    .from(projectSlugHistory)
    .where(and(eq(projectSlugHistory.slug, slug), exceptProjectId ? sql`${projectSlugHistory.projectId} <> ${exceptProjectId}` : undefined))
    .limit(1);
  return Boolean(past);
}

export async function insertSlugHistory(slug: string, projectId: string, executor: DbExecutor = db): Promise<void> {
  await executor.insert(projectSlugHistory).values({ slug, projectId }).onConflictDoNothing();
}

/** The project an address belongs to: its current one, or one it used to have. */
export async function findProjectBySlug(slug: string, executor: DbExecutor = db): Promise<ProjectRow | null> {
  const [current] = await executor.select().from(projects).where(and(eq(projects.slug, slug), isNull(projects.deletedAt))).limit(1);
  if (current) return current;
  const [past] = await executor
    .select({ project: projects })
    .from(projectSlugHistory)
    .innerJoin(projects, eq(projects.id, projectSlugHistory.projectId))
    .where(and(eq(projectSlugHistory.slug, slug), isNull(projects.deletedAt)))
    .limit(1);
  return past?.project ?? null;
}

/** The organisation on the project with this role, if it is already there. */
export async function findProjectOrganisationByRole(projectId: string, organisationId: string, projectRole: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select()
    .from(projectOrganisations)
    .where(and(eq(projectOrganisations.projectId, projectId), eq(projectOrganisations.organisationId, organisationId), eq(projectOrganisations.projectRole, projectRole), isNull(projectOrganisations.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** Everyone with an active membership on the project, whatever their role. */
export async function activeMemberUserIds(projectId: string, executor: DbExecutor = db): Promise<Set<string>> {
  const rows = await executor
    .select({ userId: projectMembers.userId })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt)));
  return new Set(rows.map((r) => r.userId));
}

/** The project manager's email switches. */
export async function setEmailSwitches(projectId: string, values: { emailClosingContractor?: boolean; emailClosingClient?: boolean; emailScheduled?: boolean }, executor: DbExecutor = db) {
  const [row] = await executor.update(projects).set({ ...values, updatedAt: new Date(), version: sql`${projects.version} + 1` }).where(and(eq(projects.id, projectId), isNull(projects.deletedAt))).returning();
  return row ?? null;
}

/** The project's own alert switch and pause. */
export async function setAlertSwitch(projectId: string, values: { alertsEnabled?: boolean; alertsPausedUntil?: string | null }, executor: DbExecutor = db) {
  const [row] = await executor.update(projects).set({ ...values, updatedAt: new Date(), version: sql`${projects.version} + 1` }).where(and(eq(projects.id, projectId), isNull(projects.deletedAt))).returning();
  return row ?? null;
}
