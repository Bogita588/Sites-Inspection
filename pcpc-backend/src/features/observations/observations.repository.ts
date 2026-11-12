import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { disciplines } from '../../database/schema/disciplines.js';
import { observations, siteVisits } from '../../database/schema/site-operations.js';
import type { Visibility } from '../../shared/constants/database.js';

export type ObservationRow = typeof observations.$inferSelect;
export type NewObservation = typeof observations.$inferInsert;

export async function insertObservation(values: NewObservation, executor: DbExecutor = db): Promise<ObservationRow> {
  const [row] = await executor.insert(observations).values(values).returning();
  if (!row) throw new Error('Observation insert returned no row');
  return row;
}

export async function findObservation(projectId: string, id: string, executor: DbExecutor = db): Promise<ObservationRow | null> {
  const [row] = await executor
    .select()
    .from(observations)
    .where(and(eq(observations.id, id), eq(observations.projectId, projectId), isNull(observations.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listObservations(
  projectId: string,
  visibilities: Visibility[],
  filter: { siteVisitId?: string | undefined; category?: string | undefined; affectsBoq?: boolean | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
): Promise<ObservationRow[]> {
  if (visibilities.length === 0) return [];
  return executor
    .select()
    .from(observations)
    .where(
      and(
        eq(observations.projectId, projectId),
        isNull(observations.deletedAt),
        inArray(observations.visibility, visibilities),
        filter.siteVisitId ? eq(observations.siteVisitId, filter.siteVisitId) : undefined,
        filter.category ? eq(observations.category, filter.category) : undefined,
        filter.affectsBoq === undefined ? undefined : eq(observations.affectsBoq, filter.affectsBoq),
      ),
    )
    .orderBy(desc(observations.createdAt), desc(observations.id))
    .limit(page.limit)
    .offset(page.offset);
}

/** Compare-and-set on the version. Null means someone else changed it first. */
export async function updateObservation(
  projectId: string,
  id: string,
  expectedVersion: number,
  changes: Partial<NewObservation>,
  executor: DbExecutor = db,
): Promise<ObservationRow | null> {
  const [row] = await executor
    .update(observations)
    .set({ ...changes, updatedAt: new Date(), version: sql`${observations.version} + 1` })
    .where(and(eq(observations.id, id), eq(observations.projectId, projectId), eq(observations.version, expectedVersion), isNull(observations.deletedAt)))
    .returning();
  return row ?? null;
}

export async function siteVisitExists(projectId: string, siteVisitId: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: siteVisits.id })
    .from(siteVisits)
    .where(and(eq(siteVisits.id, siteVisitId), eq(siteVisits.projectId, projectId), isNull(siteVisits.deletedAt)))
    .limit(1);
  return Boolean(row);
}

export async function findDisciplineByKey(key: string, executor: DbExecutor = db) {
  const [row] = await executor.select({ id: disciplines.id }).from(disciplines).where(eq(disciplines.key, key)).limit(1);
  return row ?? null;
}

/** How many records each visit has, among those the viewer may see. Records not tied to a visit are not counted. */
export async function countBySiteVisit(projectId: string, visibilities: Visibility[], executor: DbExecutor = db): Promise<Record<string, number>> {
  if (visibilities.length === 0) return {};
  const rows = await executor
    .select({ siteVisitId: observations.siteVisitId, total: sql<number>`count(*)::int` })
    .from(observations)
    .where(and(eq(observations.projectId, projectId), isNull(observations.deletedAt), isNotNull(observations.siteVisitId), inArray(observations.visibility, visibilities)))
    .groupBy(observations.siteVisitId);
  return Object.fromEntries(rows.map((row) => [row.siteVisitId as string, row.total]));
}

/** The status of a visit in this project, or null. Used to protect records of a completed visit. */
export async function siteVisitStatus(projectId: string, siteVisitId: string, executor: DbExecutor = db): Promise<string | null> {
  const [row] = await executor.select({ status: siteVisits.status }).from(siteVisits).where(and(eq(siteVisits.id, siteVisitId), eq(siteVisits.projectId, projectId), isNull(siteVisits.deletedAt))).limit(1);
  return row?.status ?? null;
}
