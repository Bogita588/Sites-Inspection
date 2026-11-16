import { and, desc, eq, gt, inArray, isNull, lt, notExists, sql, type SQL } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { roles } from '../../database/schema/access-control.js';
import { auditLogs } from '../../database/schema/cross-cutting.js';
import { notificationDeliveries, notifications } from '../../database/schema/notifications.js';
import { organisations } from '../../database/schema/organisations.js';
import { projectMembers, projects } from '../../database/schema/projects.js';
import { instructions } from '../../database/schema/site-operations.js';
import { users } from '../../database/schema/users.js';

const counts = <K extends string>(rows: { key: K; n: number }[]) => Object.fromEntries(rows.map((r) => [r.key, r.n])) as Record<K, number>;

export async function userCounts(now: Date, executor: DbExecutor = db) {
  const byStatus = await executor
    .select({ key: users.status, n: sql<number>`count(*)::int` })
    .from(users)
    .where(isNull(users.deletedAt))
    .groupBy(users.status);
  const [locked] = await executor
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(and(isNull(users.deletedAt), gt(users.lockedUntil, now)));
  return { byStatus: counts(byStatus), locked: locked?.n ?? 0 };
}

/** People who were invited before `before` and have still not accepted. */
export async function staleInvites(before: Date, executor: DbExecutor = db) {
  return executor
    .select({ id: users.id, fullName: users.fullName, email: users.email, invitedAt: users.createdAt })
    .from(users)
    .where(and(isNull(users.deletedAt), eq(users.status, 'invited'), lt(users.createdAt, before)))
    .orderBy(users.createdAt)
    .limit(10);
}

export async function lockedUsers(now: Date, executor: DbExecutor = db) {
  return executor
    .select({ id: users.id, fullName: users.fullName, email: users.email, lockedUntil: users.lockedUntil })
    .from(users)
    .where(and(isNull(users.deletedAt), gt(users.lockedUntil, now)))
    .orderBy(users.fullName)
    .limit(10);
}

export async function projectCounts(executor: DbExecutor = db) {
  const byStatus = await executor.select({ key: projects.status, n: sql<number>`count(*)::int` }).from(projects).where(isNull(projects.deletedAt)).groupBy(projects.status);
  const byPhase = await executor
    .select({ key: projects.lifecyclePhase, n: sql<number>`count(*)::int` })
    .from(projects)
    .where(and(isNull(projects.deletedAt), eq(projects.status, 'active')))
    .groupBy(projects.lifecyclePhase);
  return { byStatus: counts(byStatus), activeByPhase: counts(byPhase) };
}

export async function organisationCounts(executor: DbExecutor = db) {
  const rows = await executor
    .select({ key: organisations.type, n: sql<number>`count(*)::int` })
    .from(organisations)
    .where(and(isNull(organisations.deletedAt), eq(organisations.isActive, true)))
    .groupBy(organisations.type);
  return counts(rows);
}

/** Active projects with nobody active in the given project role. */
export async function activeProjectsWithout(roleKey: string, executor: DbExecutor = db) {
  return executor
    .select({ id: projects.id, reference: projects.reference, name: projects.name })
    .from(projects)
    .where(
      and(
        isNull(projects.deletedAt),
        eq(projects.status, 'active'),
        notExists(
          executor
            .select({ one: sql`1` })
            .from(projectMembers)
            .innerJoin(roles, eq(roles.id, projectMembers.roleId))
            .where(and(eq(projectMembers.projectId, projects.id), eq(roles.key, roleKey), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt))),
        ),
      ),
    )
    .orderBy(projects.name)
    .limit(10);
}

export async function emailCounts(since: Date, executor: DbExecutor = db) {
  const rows = await executor
    .select({ key: notificationDeliveries.status, n: sql<number>`count(*)::int` })
    .from(notificationDeliveries)
    .where(gt(notificationDeliveries.createdAt, since))
    .groupBy(notificationDeliveries.status);
  const [waiting] = await executor
    .select({ n: sql<number>`count(*)::int` })
    .from(notificationDeliveries)
    .where(inArray(notificationDeliveries.status, ['pending']));
  return { last24h: counts(rows), waiting: waiting?.n ?? 0 };
}

export async function recentActivity(limit: number, executor: DbExecutor = db) {
  return executor
    .select({
      id: auditLogs.id,
      occurredAt: auditLogs.occurredAt,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      projectId: auditLogs.projectId,
      actorName: users.fullName,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .orderBy(desc(auditLogs.occurredAt), desc(auditLogs.id))
    .limit(limit);
}

/** Every project with who runs it, how big the team is, and how many instructions are open and late. */
export async function allProjects(today: string, executor: DbExecutor = db) {
  return executor
    .select({
      id: projects.id,
      reference: projects.reference,
      name: projects.name,
      status: projects.status,
      lifecyclePhase: projects.lifecyclePhase,
      plannedStartDate: projects.plannedStartDate,
      plannedEndDate: projects.plannedEndDate,
      managerName: sql<string | null>`(select u.full_name from ${projectMembers} pm join ${roles} r on r.id = pm.role_id join ${users} u on u.id = pm.user_id where pm.project_id = projects.id and r.key = 'project_manager' and pm.status = 'active' and pm.deleted_at is null order by pm.created_at limit 1)`,
      teamSize: sql<number>`(select count(distinct pm.user_id)::int from ${projectMembers} pm where pm.project_id = projects.id and pm.status = 'active' and pm.deleted_at is null)`,
      openInstructions: sql<number>`(select count(*)::int from ${instructions} i where i.project_id = projects.id and i.deleted_at is null and i.status not in ('draft', 'completed', 'withdrawn'))`,
      lateInstructions: sql<number>`(select count(*)::int from ${instructions} i where i.project_id = projects.id and i.deleted_at is null and i.status not in ('draft', 'completed', 'withdrawn') and i.due_date < ${today}::date)`,
    })
    .from(projects)
    .where(isNull(projects.deletedAt))
    .orderBy(projects.name);
}

/** The email outbox, newest first, with who it is for and what it was about. */
export async function listEmails(filter: { status?: string | undefined }, page: { limit: number; offset: number }, executor: DbExecutor = db) {
  const where: SQL | undefined = filter.status ? eq(notificationDeliveries.status, filter.status) : undefined;
  const rows = await executor
    .select({
      id: notificationDeliveries.id,
      status: notificationDeliveries.status,
      attempts: notificationDeliveries.attempts,
      nextAttemptAt: notificationDeliveries.nextAttemptAt,
      lastError: notificationDeliveries.lastError,
      sentAt: notificationDeliveries.sentAt,
      createdAt: notificationDeliveries.createdAt,
      recipientName: users.fullName,
      recipientEmail: users.email,
      title: notifications.title,
      event: notifications.event,
      projectId: notifications.projectId,
    })
    .from(notificationDeliveries)
    .innerJoin(notifications, eq(notifications.id, notificationDeliveries.notificationId))
    .innerJoin(users, eq(users.id, notificationDeliveries.userId))
    .where(where)
    .orderBy(desc(notificationDeliveries.createdAt), desc(notificationDeliveries.id))
    .limit(page.limit)
    .offset(page.offset);
  const [count] = await executor.select({ n: sql<number>`count(*)::int` }).from(notificationDeliveries).where(where);
  const byStatus = await executor.select({ key: notificationDeliveries.status, n: sql<number>`count(*)::int` }).from(notificationDeliveries).groupBy(notificationDeliveries.status);
  return { rows, total: count?.n ?? 0, byStatus: counts(byStatus) };
}

export async function findDelivery(id: string, executor: DbExecutor = db) {
  const [row] = await executor.select({ id: notificationDeliveries.id, status: notificationDeliveries.status, attempts: notificationDeliveries.attempts }).from(notificationDeliveries).where(eq(notificationDeliveries.id, id)).limit(1);
  return row ?? null;
}

/** Puts a failed email back in the queue, as if new. */
export async function requeueDelivery(id: string, now: Date, executor: DbExecutor = db): Promise<boolean> {
  const rows = await executor
    .update(notificationDeliveries)
    .set({ status: 'pending', attempts: 0, nextAttemptAt: now, lastError: null, updatedAt: now })
    .where(and(eq(notificationDeliveries.id, id), eq(notificationDeliveries.status, 'failed')))
    .returning({ id: notificationDeliveries.id });
  return rows.length > 0;
}
