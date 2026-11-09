import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { meetingAttendees, meetingItems, meetings } from '../../database/schema/meetings.js';
import { projectMembers } from '../../database/schema/projects.js';
import { instructions } from '../../database/schema/site-operations.js';
import type { MeetingItemStatus, MeetingStatus, Visibility } from '../../shared/constants/database.js';

export type MeetingRow = typeof meetings.$inferSelect;
export type ItemRow = typeof meetingItems.$inferSelect;

export async function insertMeeting(values: typeof meetings.$inferInsert, executor: DbExecutor = db): Promise<MeetingRow> {
  const [row] = await executor.insert(meetings).values(values).returning();
  if (!row) throw new Error('Meeting insert returned no row');
  return row;
}

export async function findMeeting(projectId: string, id: string, executor: DbExecutor = db): Promise<MeetingRow | null> {
  const [row] = await executor
    .select()
    .from(meetings)
    .where(and(eq(meetings.id, id), eq(meetings.projectId, projectId), isNull(meetings.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listMeetings(
  projectId: string,
  visibilities: Visibility[],
  filter: { status?: MeetingStatus | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
): Promise<MeetingRow[]> {
  if (visibilities.length === 0) return [];
  return executor
    .select()
    .from(meetings)
    .where(
      and(
        eq(meetings.projectId, projectId),
        isNull(meetings.deletedAt),
        inArray(meetings.visibility, visibilities),
        filter.status ? eq(meetings.status, filter.status) : undefined,
      ),
    )
    .orderBy(desc(meetings.scheduledAt), desc(meetings.id))
    .limit(page.limit)
    .offset(page.offset);
}

/** Only edits the version the caller read, and only while the minutes are not issued. */
export async function updateMeeting(
  projectId: string,
  id: string,
  expectedVersion: number,
  changes: Partial<typeof meetings.$inferInsert>,
  executor: DbExecutor = db,
): Promise<MeetingRow | null> {
  const [row] = await executor
    .update(meetings)
    .set({ ...changes, updatedAt: new Date(), version: sql`${meetings.version} + 1` })
    .where(
      and(
        eq(meetings.id, id),
        eq(meetings.projectId, projectId),
        eq(meetings.version, expectedVersion),
        inArray(meetings.status, ['scheduled', 'held']),
        isNull(meetings.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}

export async function transitionMeeting(
  projectId: string,
  id: string,
  from: MeetingStatus,
  to: MeetingStatus,
  changes: Partial<typeof meetings.$inferInsert>,
  executor: DbExecutor = db,
): Promise<MeetingRow | null> {
  const [row] = await executor
    .update(meetings)
    .set({ ...changes, status: to, updatedAt: new Date(), version: sql`${meetings.version} + 1` })
    .where(and(eq(meetings.id, id), eq(meetings.projectId, projectId), eq(meetings.status, from), isNull(meetings.deletedAt)))
    .returning();
  return row ?? null;
}

export async function findActiveMemberIds(projectId: string, userIds: string[], executor: DbExecutor = db): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await executor
    .selectDistinct({ userId: projectMembers.userId })
    .from(projectMembers)
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        eq(projectMembers.status, 'active'),
        isNull(projectMembers.deletedAt),
        inArray(projectMembers.userId, userIds),
      ),
    );
  return new Set(rows.map((row) => row.userId));
}

export async function insertAttendees(meetingId: string, userIds: string[], executor: DbExecutor = db): Promise<void> {
  if (userIds.length === 0) return;
  await executor.insert(meetingAttendees).values(userIds.map((userId) => ({ meetingId, userId }))).onConflictDoNothing();
}

export async function listAttendees(meetingId: string, executor: DbExecutor = db) {
  return executor
    .select({ userId: meetingAttendees.userId, attendance: meetingAttendees.attendance })
    .from(meetingAttendees)
    .where(eq(meetingAttendees.meetingId, meetingId));
}

/** Invited people who are not listed become absent; everyone listed is recorded as attended. */
export async function recordAttendance(meetingId: string, attendedUserIds: string[], executor: DbExecutor = db): Promise<void> {
  await executor.update(meetingAttendees).set({ attendance: 'absent', updatedAt: new Date() }).where(eq(meetingAttendees.meetingId, meetingId));
  if (attendedUserIds.length === 0) return;
  await executor
    .insert(meetingAttendees)
    .values(attendedUserIds.map((userId) => ({ meetingId, userId, attendance: 'attended' })))
    .onConflictDoUpdate({
      target: [meetingAttendees.meetingId, meetingAttendees.userId],
      set: { attendance: 'attended', updatedAt: new Date() },
    });
}

export async function insertItem(values: typeof meetingItems.$inferInsert, executor: DbExecutor = db): Promise<ItemRow> {
  const [row] = await executor.insert(meetingItems).values(values).returning();
  if (!row) throw new Error('Meeting item insert returned no row');
  return row;
}

export async function findItem(meetingId: string, itemId: string, executor: DbExecutor = db): Promise<ItemRow | null> {
  const [row] = await executor
    .select()
    .from(meetingItems)
    .where(and(eq(meetingItems.id, itemId), eq(meetingItems.meetingId, meetingId)))
    .limit(1);
  return row ?? null;
}

export async function listItems(meetingId: string, executor: DbExecutor = db): Promise<ItemRow[]> {
  return executor.select().from(meetingItems).where(eq(meetingItems.meetingId, meetingId)).orderBy(asc(meetingItems.createdAt), asc(meetingItems.id));
}

/** Compare-and-set on status so two people cannot both complete the same action. */
export async function setItemStatus(
  itemId: string,
  from: MeetingItemStatus,
  to: MeetingItemStatus,
  executor: DbExecutor = db,
): Promise<ItemRow | null> {
  const [row] = await executor
    .update(meetingItems)
    .set({
      status: to,
      completedAt: to === 'done' ? new Date() : null,
      updatedAt: new Date(),
      version: sql`${meetingItems.version} + 1`,
    })
    .where(and(eq(meetingItems.id, itemId), eq(meetingItems.status, from), eq(meetingItems.kind, 'action')))
    .returning();
  return row ?? null;
}

/** Actions across all meetings the viewer may see. This is the "outstanding actions" list. */
export async function listActions(
  projectId: string,
  visibilities: Visibility[],
  filter: { status: MeetingItemStatus; ownerUserId?: string | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
) {
  if (visibilities.length === 0) return [];
  return executor
    .select({
      id: meetingItems.id,
      meetingId: meetingItems.meetingId,
      meetingReference: meetings.reference,
      meetingTitle: meetings.title,
      description: meetingItems.description,
      ownerUserId: meetingItems.ownerUserId,
      dueDate: meetingItems.dueDate,
      status: meetingItems.status,
      linkedInstructionId: meetingItems.linkedInstructionId,
      completedAt: meetingItems.completedAt,
    })
    .from(meetingItems)
    .innerJoin(meetings, eq(meetings.id, meetingItems.meetingId))
    .where(
      and(
        eq(meetingItems.projectId, projectId),
        eq(meetingItems.kind, 'action'),
        eq(meetingItems.status, filter.status),
        isNull(meetings.deletedAt),
        inArray(meetings.visibility, visibilities),
        filter.ownerUserId ? eq(meetingItems.ownerUserId, filter.ownerUserId) : undefined,
      ),
    )
    .orderBy(asc(meetingItems.dueDate), asc(meetingItems.createdAt))
    .limit(page.limit)
    .offset(page.offset);
}

export async function instructionInProject(projectId: string, id: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: instructions.id })
    .from(instructions)
    .where(and(eq(instructions.id, id), eq(instructions.projectId, projectId), isNull(instructions.deletedAt)))
    .limit(1);
  return Boolean(row);
}
