import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { projectMembers } from '../../database/schema/projects.js';
import { siteVisitAttendees, siteVisits } from '../../database/schema/site-operations.js';
import type { SiteVisitStatus } from '../../shared/constants/database.js';

export type SiteVisitRow = typeof siteVisits.$inferSelect;
export type NewSiteVisit = typeof siteVisits.$inferInsert;

export async function insertSiteVisit(values: NewSiteVisit, executor: DbExecutor = db): Promise<SiteVisitRow> {
  const [row] = await executor.insert(siteVisits).values(values).returning();
  if (!row) throw new Error('Site visit insert returned no row');
  return row;
}

export async function findSiteVisit(projectId: string, id: string, executor: DbExecutor = db): Promise<SiteVisitRow | null> {
  const [row] = await executor
    .select()
    .from(siteVisits)
    .where(and(eq(siteVisits.id, id), eq(siteVisits.projectId, projectId), isNull(siteVisits.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** Ticks or unticks the checklist at the top of an open page. */
export async function updateReportKinds(projectId: string, id: string, reportKinds: string[], executor: DbExecutor = db): Promise<SiteVisitRow | null> {
  const [row] = await executor
    .update(siteVisits)
    .set({ reportKinds, updatedAt: new Date() })
    .where(and(eq(siteVisits.projectId, projectId), eq(siteVisits.id, id), isNull(siteVisits.deletedAt)))
    .returning();
  return row ?? null;
}

export async function listSiteVisits(
  projectId: string,
  filter: { status?: SiteVisitStatus | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
): Promise<SiteVisitRow[]> {
  return executor
    .select()
    .from(siteVisits)
    .where(
      and(
        eq(siteVisits.projectId, projectId),
        isNull(siteVisits.deletedAt),
        filter.status ? eq(siteVisits.status, filter.status) : undefined,
      ),
    )
    .orderBy(desc(siteVisits.createdAt), desc(siteVisits.id))
    .limit(page.limit)
    .offset(page.offset);
}

/**
 * Compare-and-set: only moves the visit if it is still in `from`. Returns null
 * when someone else changed it first, so callers can answer 409.
 */
export async function transitionSiteVisit(
  projectId: string,
  id: string,
  from: SiteVisitStatus,
  to: SiteVisitStatus,
  changes: Partial<NewSiteVisit>,
  executor: DbExecutor = db,
): Promise<SiteVisitRow | null> {
  const [row] = await executor
    .update(siteVisits)
    .set({ ...changes, status: to, updatedAt: new Date(), version: sql`${siteVisits.version} + 1` })
    .where(
      and(
        eq(siteVisits.id, id),
        eq(siteVisits.projectId, projectId),
        eq(siteVisits.status, from),
        isNull(siteVisits.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}

/** Which of these users are active members of the project. */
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

export async function listAttendees(siteVisitId: string, executor: DbExecutor = db) {
  return executor
    .select({ userId: siteVisitAttendees.userId, attendance: siteVisitAttendees.attendance })
    .from(siteVisitAttendees)
    .where(eq(siteVisitAttendees.siteVisitId, siteVisitId));
}

/** Everyone invited and not listed becomes absent; everyone listed is recorded as attended. */
export async function recordAttendance(siteVisitId: string, attendedUserIds: string[], executor: DbExecutor = db): Promise<void> {
  await executor
    .update(siteVisitAttendees)
    .set({ attendance: 'absent', updatedAt: new Date() })
    .where(eq(siteVisitAttendees.siteVisitId, siteVisitId));
  if (attendedUserIds.length === 0) return;
  await executor
    .insert(siteVisitAttendees)
    .values(attendedUserIds.map((userId) => ({ siteVisitId, userId, attendance: 'attended' })))
    .onConflictDoUpdate({
      target: [siteVisitAttendees.siteVisitId, siteVisitAttendees.userId],
      set: { attendance: 'attended', updatedAt: new Date() },
    });
}

/** Attendees for many visits in ONE query, so a list never costs one request per visit. */
export async function listAttendeesForVisits(siteVisitIds: string[], executor: DbExecutor = db) {
  if (siteVisitIds.length === 0) return [];
  return executor
    .select({
      siteVisitId: siteVisitAttendees.siteVisitId,
      userId: siteVisitAttendees.userId,
      attendance: siteVisitAttendees.attendance,
    })
    .from(siteVisitAttendees)
    .where(inArray(siteVisitAttendees.siteVisitId, siteVisitIds));
}

/** Writes down that the contractor acknowledged the inspection's set: who, how, when, and who wrote it. */
export async function recordAcknowledgement(
  projectId: string,
  id: string,
  ack: { rep: { userId: string }; recordedBy: string; method: string; happenedAt: Date },
  executor: DbExecutor = db,
): Promise<SiteVisitRow | null> {
  const [row] = await executor
    .update(siteVisits)
    .set({ acknowledgedAt: ack.happenedAt, acknowledgedByUserId: ack.rep.userId, acknowledgementRecordedBy: ack.recordedBy, acknowledgementMethod: ack.method, updatedAt: new Date() })
    .where(and(eq(siteVisits.projectId, projectId), eq(siteVisits.id, id), isNull(siteVisits.deletedAt)))
    .returning();
  return row ?? null;
}
