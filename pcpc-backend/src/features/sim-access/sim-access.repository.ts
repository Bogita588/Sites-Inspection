import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { siteVisitAttendees, siteVisits } from '../../database/schema/site-operations.js';

export async function findVisit(projectId: string, id: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select()
    .from(siteVisits)
    .where(and(eq(siteVisits.id, id), eq(siteVisits.projectId, projectId), isNull(siteVisits.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listVisitAttendees(siteVisitId: string, executor: DbExecutor = db) {
  return executor
    .select({ userId: siteVisitAttendees.userId, attendance: siteVisitAttendees.attendance })
    .from(siteVisitAttendees)
    .where(eq(siteVisitAttendees.siteVisitId, siteVisitId));
}
