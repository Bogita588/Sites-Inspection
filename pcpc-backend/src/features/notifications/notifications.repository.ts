import { and, desc, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor, Tx } from '../../database/transaction.js';
import { roles, userSystemRoles } from '../../database/schema/access-control.js';
import { emailPreferences, notificationDeliveries, notificationPreferences, notifications } from '../../database/schema/notifications.js';
import { instructions, siteVisits } from '../../database/schema/site-operations.js';
import { projectMembers, projects } from '../../database/schema/projects.js';
import { users } from '../../database/schema/users.js';

export type NotificationRow = typeof notifications.$inferSelect & { projectName: string; projectReference: string; projectSlug: string };
export type NewNotification = typeof notifications.$inferInsert;

/** The people who hold a role on the project now (optionally only those placed under one project organisation). */
export async function activeMembersWithRole(projectId: string, roleKey: string, projectOrganisationId: string | null, executor: DbExecutor): Promise<string[]> {
  const rows = await executor
    .select({ userId: projectMembers.userId })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        eq(projectMembers.status, 'active'),
        isNull(projectMembers.deletedAt),
        eq(roles.key, roleKey),
        projectOrganisationId ? eq(projectMembers.projectOrganisationId, projectOrganisationId) : undefined,
      ),
    );
  return rows.map((row) => row.userId);
}

/** Everyone who holds a platform-wide role (for example the Project Lead), apart from disabled accounts. */
export async function activeSystemRoleHolders(roleKey: string, executor: DbExecutor): Promise<string[]> {
  const rows = await executor
    .select({ userId: userSystemRoles.userId })
    .from(userSystemRoles)
    .innerJoin(roles, eq(roles.id, userSystemRoles.roleId))
    .innerJoin(users, eq(users.id, userSystemRoles.userId))
    .where(and(eq(roles.key, roleKey), sql`${users.status} <> 'disabled'`, isNull(users.deletedAt)));
  return rows.map((row) => row.userId);
}

/** Only people still on the project can be told about it. */
export async function stillOnProject(projectId: string, userIds: string[], executor: DbExecutor): Promise<string[]> {
  if (userIds.length === 0) return [];
  const rows = await executor
    .selectDistinct({ userId: projectMembers.userId })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt), inArray(projectMembers.userId, userIds)));
  return rows.map((row) => row.userId);
}

export interface CreatedNotification {
  id: string;
  userId: string;
  category: string;
}

export async function insertMany(values: NewNotification[], executor: DbExecutor): Promise<CreatedNotification[]> {
  if (values.length === 0) return [];
  return executor.insert(notifications).values(values).returning({ id: notifications.id, userId: notifications.userId, category: notifications.category });
}

/** Queues an email for each of these notifications, unless the person has switched that category off. Returns how many were queued. */
export async function queueEmails(created: CreatedNotification[], executor: DbExecutor): Promise<number> {
  if (created.length === 0) return 0;
  const off = await executor
    .select({ userId: notificationPreferences.userId, category: notificationPreferences.category })
    .from(notificationPreferences)
    .where(and(inArray(notificationPreferences.userId, [...new Set(created.map((row) => row.userId))]), eq(notificationPreferences.emailEnabled, false)));
  const switchedOff = new Set(off.map((row) => `${row.userId}:${row.category}`));
  const wanted = created.filter((row) => !switchedOff.has(`${row.userId}:${row.category}`));
  if (wanted.length === 0) return 0;
  await executor.insert(notificationDeliveries).values(wanted.map((row) => ({ notificationId: row.id, userId: row.userId })));
  return wanted.length;
}

/* ------------------------------- sending the emails ------------------------------- */

/**
 * Takes up to `batch` emails that are due, and pushes their due time on by the lease, so that a worker that dies mid-send has its rows
 * tried again later and two workers never hold the same row. SKIP LOCKED lets several workers share the queue.
 */
export async function claimDue(now: Date, batch: number, leaseMs: number, tx: Tx): Promise<string[]> {
  const due = await tx
    .select({ id: notificationDeliveries.id })
    .from(notificationDeliveries)
    .where(and(eq(notificationDeliveries.status, 'pending'), lte(notificationDeliveries.nextAttemptAt, now)))
    .orderBy(notificationDeliveries.nextAttemptAt)
    .limit(batch)
    .for('update', { skipLocked: true });
  if (due.length === 0) return [];
  const ids = due.map((row) => row.id);
  await tx.update(notificationDeliveries).set({ nextAttemptAt: new Date(now.getTime() + leaseMs), updatedAt: now }).where(inArray(notificationDeliveries.id, ids));
  return ids;
}

export interface DeliveryRow {
  id: string;
  /** The person the email is for. */
  userId: string;
  attempts: number;
  userStatus: string;
  email: string;
  fullName: string;
  entityType: string;
  entityId: string;
  projectId: string;
  projectName: string;
  projectReference: string;
  projectSlug: string;
  title: string;
  body: string | null;
  /** The person's role on the project now, or null when they are no longer on it. */
  roleKey: string | null;
}

export async function loadForSend(ids: string[], executor: DbExecutor = db): Promise<DeliveryRow[]> {
  if (ids.length === 0) return [];
  return executor
    .select({
      id: notificationDeliveries.id,
      userId: users.id,
      attempts: notificationDeliveries.attempts,
      userStatus: users.status,
      email: users.email,
      fullName: users.fullName,
      entityType: notifications.entityType,
      entityId: notifications.entityId,
      projectId: notifications.projectId,
      projectName: projects.name,
      projectReference: projects.reference,
      projectSlug: projects.slug,
      title: notifications.title,
      body: notifications.body,
      roleKey: sql<string | null>`(SELECT r.key FROM project_members pm JOIN roles r ON r.id = pm.role_id WHERE pm.project_id = ${notifications.projectId} AND pm.user_id = ${notifications.userId} AND pm.status = 'active' AND pm.deleted_at IS NULL ORDER BY r.key LIMIT 1)`,
    })
    .from(notificationDeliveries)
    .innerJoin(notifications, eq(notifications.id, notificationDeliveries.notificationId))
    .innerJoin(users, eq(users.id, notificationDeliveries.userId))
    .innerJoin(projects, eq(projects.id, notifications.projectId))
    .where(inArray(notificationDeliveries.id, ids));
}

export async function markSent(id: string, attempts: number, messageId: string | null, at: Date, executor: DbExecutor = db): Promise<void> {
  await executor.update(notificationDeliveries).set({ status: 'sent', attempts, sentAt: at, providerMessageId: messageId, lastError: null, updatedAt: at }).where(eq(notificationDeliveries.id, id));
}

/** Nothing was sent and nothing will be: the person left or is disabled, or no mail service is configured. */
export async function markSkipped(id: string, reason: string, at: Date, executor: DbExecutor = db): Promise<void> {
  await executor.update(notificationDeliveries).set({ status: 'skipped', lastError: reason, updatedAt: at }).where(eq(notificationDeliveries.id, id));
}

export async function markRetry(id: string, attempts: number, nextAttemptAt: Date, reason: string, executor: DbExecutor = db): Promise<void> {
  await executor.update(notificationDeliveries).set({ attempts, nextAttemptAt, lastError: reason, updatedAt: new Date() }).where(eq(notificationDeliveries.id, id));
}

export async function markFailed(id: string, attempts: number, reason: string, executor: DbExecutor = db): Promise<void> {
  await executor.update(notificationDeliveries).set({ status: 'failed', attempts, lastError: reason, updatedAt: new Date() }).where(eq(notificationDeliveries.id, id));
}

/* --------------------------------- preferences --------------------------------- */

export async function listPreferences(userId: string, executor: DbExecutor = db) {
  return executor
    .select({ category: notificationPreferences.category, emailEnabled: notificationPreferences.emailEnabled })
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId));
}

export async function setPreference(userId: string, category: string, emailEnabled: boolean, executor: DbExecutor = db): Promise<void> {
  await executor
    .insert(notificationPreferences)
    .values({ userId, category, emailEnabled })
    .onConflictDoUpdate({ target: [notificationPreferences.userId, notificationPreferences.category], set: { emailEnabled, updatedAt: new Date() } });
}

/**
 * Visible to the person: their own, and only for projects they are still on. The Project Lead is on no project (the role is
 * platform-wide), so project updates (a new phase) reach them whatever project they are about.
 */
const visibleTo = (userId: string) =>
  and(
    eq(notifications.userId, userId),
    sql`(EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = ${notifications.projectId} AND pm.user_id = ${notifications.userId} AND pm.status = 'active' AND pm.deleted_at IS NULL)
      OR (${notifications.category} = 'project' AND EXISTS (SELECT 1 FROM user_system_roles usr JOIN roles r ON r.id = usr.role_id WHERE usr.user_id = ${notifications.userId} AND r.key = 'main_consultant')))`,
  );

export async function listFor(userId: string, limit: number, unreadOnly: boolean, executor: DbExecutor = db): Promise<NotificationRow[]> {
  // Each notice says which project it is about: the name, the reference and the address name.
  const rows = await executor
    .select({ notification: notifications, projectName: projects.name, projectReference: projects.reference, projectSlug: projects.slug })
    .from(notifications)
    .innerJoin(projects, eq(projects.id, notifications.projectId))
    .where(and(visibleTo(userId), unreadOnly ? isNull(notifications.readAt) : undefined))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit);
  return rows.map((row) => ({ ...row.notification, projectName: row.projectName, projectReference: row.projectReference, projectSlug: row.projectSlug }));
}

export async function countUnread(userId: string, executor: DbExecutor = db): Promise<number> {
  const [row] = await executor
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(visibleTo(userId), isNull(notifications.readAt)));
  return row?.count ?? 0;
}

/** Marks one of the person's own notifications read. Returns false when it is not theirs (or does not exist). */
export async function markRead(userId: string, id: string, executor: DbExecutor = db): Promise<boolean> {
  const rows = await executor
    .update(notifications)
    .set({ readAt: sql`coalesce(${notifications.readAt}, now())` })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
    .returning({ id: notifications.id });
  return rows.length > 0;
}

export async function markAllRead(userId: string, executor: DbExecutor = db): Promise<number> {
  const rows = await executor
    .update(notifications)
    .set({ readAt: sql`now()` })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
    .returning({ id: notifications.id });
  return rows.length;
}

/**
 * Which of these people are contractor, client or beneficiary representatives on the project AND have no working account yet (never signed in, or disabled). They read by the email the
 * issuer prepares (with a link that needs no password); people with an account are emailed by the platform like everyone else.
 */
export async function externalContacts(projectId: string, userIds: string[], roleKeys: readonly string[], executor: DbExecutor = db): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await executor
    .select({ userId: projectMembers.userId })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt), inArray(projectMembers.userId, userIds), inArray(roles.key, [...roleKeys]), sql`${users.status} <> 'active'`));
  return new Set(rows.map((row) => row.userId));
}

/** The people who hold any of these roles on the project now. */
export async function activeMembersWithRoles(projectId: string, roleKeys: readonly string[], executor: DbExecutor): Promise<{ userId: string; roleKey: string }[]> {
  if (roleKeys.length === 0) return [];
  return executor
    .selectDistinct({ userId: projectMembers.userId, roleKey: roles.key })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt), inArray(roles.key, [...roleKeys])));
}

/** The project manager's email switches. */
export async function emailSwitches(projectId: string, executor: DbExecutor) {
  const [row] = await executor
    .select({ closingToContractor: projects.emailClosingContractor, closingToClient: projects.emailClosingClient, scheduledToTeam: projects.emailScheduled })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  return row ?? { closingToContractor: true, closingToClient: false, scheduledToTeam: true };
}

/** The instructions issued on an inspection (not drafts, not withdrawn), in the order they were written. */
export async function issuedOnVisit(visitId: string, executor: DbExecutor): Promise<{ reference: string; title: string }[]> {
  return executor
    .select({ reference: instructions.reference, title: instructions.title })
    .from(instructions)
    .where(and(eq(instructions.siteVisitId, visitId), isNull(instructions.deletedAt), sql`${instructions.status} not in ('draft', 'withdrawn')`))
    .orderBy(instructions.reference);
}

/** The email address of a project's project manager other than this person (replies to a project's email go to them). */
export async function projectManagerEmail(projectId: string, exceptUserId: string, executor: DbExecutor = db): Promise<string | null> {
  const [row] = await executor
    .select({ email: users.email })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt), eq(roles.key, 'project_manager'), sql`${users.id} <> ${exceptUserId}`, sql`${users.status} = 'active'`))
    .orderBy(projectMembers.createdAt)
    .limit(1);
  return row?.email ?? null;
}

/** How the person wants their project emails grouped (one conversation per inspection unless they chose otherwise). */
export async function threadModeOf(userId: string, executor: DbExecutor = db): Promise<'inspection' | 'project' | 'separate'> {
  const [row] = await executor.select({ mode: emailPreferences.threadMode }).from(emailPreferences).where(eq(emailPreferences.userId, userId)).limit(1);
  return row?.mode === 'project' || row?.mode === 'separate' ? row.mode : 'inspection';
}

export async function saveThreadMode(userId: string, threadMode: string, executor: DbExecutor = db): Promise<void> {
  const now = new Date();
  await executor.insert(emailPreferences).values({ userId, threadMode, updatedAt: now }).onConflictDoUpdate({ target: emailPreferences.userId, set: { threadMode, updatedAt: now } });
}

/** The inspection an email is about, when it is about one (directly, or through the instruction written on it). */
export async function inspectionOf(entityType: string, entityId: string, executor: DbExecutor = db): Promise<{ id: string; reference: string } | null> {
  if (entityType === 'site_visit') {
    const [row] = await executor.select({ id: siteVisits.id, reference: siteVisits.reference }).from(siteVisits).where(eq(siteVisits.id, entityId)).limit(1);
    return row ?? null;
  }
  if (entityType === 'instruction') {
    const [row] = await executor
      .select({ id: siteVisits.id, reference: siteVisits.reference })
      .from(instructions)
      .innerJoin(siteVisits, eq(siteVisits.id, instructions.siteVisitId))
      .where(eq(instructions.id, entityId))
      .limit(1);
    return row ?? null;
  }
  return null;
}
