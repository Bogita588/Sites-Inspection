import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { roles } from '../../database/schema/access-control.js';
import { notifications } from '../../database/schema/notifications.js';
import { projectMembers } from '../../database/schema/projects.js';

export type NotificationRow = typeof notifications.$inferSelect;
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

/** Only people still on the project can be told about it. */
export async function stillOnProject(projectId: string, userIds: string[], executor: DbExecutor): Promise<string[]> {
  if (userIds.length === 0) return [];
  const rows = await executor
    .selectDistinct({ userId: projectMembers.userId })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt), inArray(projectMembers.userId, userIds)));
  return rows.map((row) => row.userId);
}

export async function insertMany(values: NewNotification[], executor: DbExecutor): Promise<void> {
  if (values.length === 0) return;
  await executor.insert(notifications).values(values);
}

/** Visible to the person: their own, and only for projects they are still on. */
const visibleTo = (userId: string) =>
  and(
    eq(notifications.userId, userId),
    sql`EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = ${notifications.projectId} AND pm.user_id = ${notifications.userId} AND pm.status = 'active' AND pm.deleted_at IS NULL)`,
  );

export async function listFor(userId: string, limit: number, unreadOnly: boolean, executor: DbExecutor = db): Promise<NotificationRow[]> {
  return executor
    .select()
    .from(notifications)
    .where(and(visibleTo(userId), unreadOnly ? isNull(notifications.readAt) : undefined))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit);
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
