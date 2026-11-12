import { and, desc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { disciplines } from '../../database/schema/disciplines.js';
import { projectMembers, projectOrganisations } from '../../database/schema/projects.js';
import { defectInstructionLinks, defects } from '../../database/schema/quality.js';
import { instructions, observations, siteVisits } from '../../database/schema/site-operations.js';
import type { DefectStatus, Visibility } from '../../shared/constants/database.js';

export type DefectRow = typeof defects.$inferSelect;
export type NewDefect = typeof defects.$inferInsert;

export async function insertDefect(values: NewDefect, executor: DbExecutor = db): Promise<DefectRow> {
  const [row] = await executor.insert(defects).values(values).returning();
  if (!row) throw new Error('Defect insert returned no row');
  return row;
}

export async function findDefect(projectId: string, id: string, executor: DbExecutor = db): Promise<DefectRow | null> {
  const [row] = await executor
    .select()
    .from(defects)
    .where(and(eq(defects.id, id), eq(defects.projectId, projectId), isNull(defects.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listDefects(
  projectId: string,
  visibilities: Visibility[],
  filter: { status?: DefectStatus | undefined; category?: string | undefined; affectsBoq?: boolean | undefined; siteVisitId?: string | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
): Promise<DefectRow[]> {
  if (visibilities.length === 0) return [];
  return executor
    .select()
    .from(defects)
    .where(
      and(
        eq(defects.projectId, projectId),
        isNull(defects.deletedAt),
        inArray(defects.visibility, visibilities),
        filter.status ? eq(defects.status, filter.status) : undefined,
        filter.category ? eq(defects.category, filter.category) : undefined,
        filter.siteVisitId ? eq(defects.siteVisitId, filter.siteVisitId) : undefined,
        filter.affectsBoq === undefined ? undefined : eq(defects.affectsBoq, filter.affectsBoq),
      ),
    )
    .orderBy(desc(defects.createdAt), desc(defects.id))
    .limit(page.limit)
    .offset(page.offset);
}

/** Edits a defect that is not closed. Null when it is closed, deleted, or the version is stale. */
export async function updateDefect(
  projectId: string,
  id: string,
  expectedVersion: number,
  changes: Partial<NewDefect>,
  executor: DbExecutor = db,
): Promise<DefectRow | null> {
  const [row] = await executor
    .update(defects)
    .set({ ...changes, updatedAt: new Date(), version: sql`${defects.version} + 1` })
    .where(and(eq(defects.id, id), eq(defects.projectId, projectId), eq(defects.version, expectedVersion), ne(defects.status, 'closed'), isNull(defects.deletedAt)))
    .returning();
  return row ?? null;
}

/** Compare-and-set on status. Null means someone else moved it first. */
export async function transitionDefect(
  projectId: string,
  id: string,
  from: DefectStatus,
  to: DefectStatus,
  changes: Partial<NewDefect>,
  executor: DbExecutor = db,
): Promise<DefectRow | null> {
  const [row] = await executor
    .update(defects)
    .set({ ...changes, status: to, updatedAt: new Date(), version: sql`${defects.version} + 1` })
    .where(and(eq(defects.id, id), eq(defects.projectId, projectId), eq(defects.status, from), isNull(defects.deletedAt)))
    .returning();
  return row ?? null;
}

export async function siteVisitExists(projectId: string, id: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: siteVisits.id })
    .from(siteVisits)
    .where(and(eq(siteVisits.id, id), eq(siteVisits.projectId, projectId), isNull(siteVisits.deletedAt)))
    .limit(1);
  return Boolean(row);
}

export async function observationExists(projectId: string, id: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: observations.id })
    .from(observations)
    .where(and(eq(observations.id, id), eq(observations.projectId, projectId), isNull(observations.deletedAt)))
    .limit(1);
  return Boolean(row);
}

export async function projectOrganisationInProject(projectId: string, id: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: projectOrganisations.id })
    .from(projectOrganisations)
    .where(and(eq(projectOrganisations.id, id), eq(projectOrganisations.projectId, projectId), isNull(projectOrganisations.deletedAt)))
    .limit(1);
  return Boolean(row);
}

export async function isActiveMember(projectId: string, userId: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: projectMembers.id })
    .from(projectMembers)
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        eq(projectMembers.userId, userId),
        eq(projectMembers.status, 'active'),
        isNull(projectMembers.deletedAt),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export async function findDisciplineByKey(key: string, executor: DbExecutor = db) {
  const [row] = await executor.select({ id: disciplines.id }).from(disciplines).where(eq(disciplines.key, key)).limit(1);
  return row ?? null;
}

export async function findInstructionForLink(projectId: string, id: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select({ id: instructions.id })
    .from(instructions)
    .where(and(eq(instructions.id, id), eq(instructions.projectId, projectId), isNull(instructions.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function insertLink(
  values: { defectId: string; instructionId: string; createdBy: string },
  executor: DbExecutor = db,
): Promise<boolean> {
  const rows = await executor.insert(defectInstructionLinks).values(values).onConflictDoNothing().returning({ id: defectInstructionLinks.defectId });
  return rows.length > 0;
}

/** Linked instructions the viewer is allowed to see (same rules as the instruction list). */
export async function listLinkedInstructions(
  defectId: string,
  scope: { visibilities: Visibility[]; includeDrafts: boolean },
  executor: DbExecutor = db,
) {
  if (scope.visibilities.length === 0) return [];
  return executor
    .select({
      id: instructions.id,
      reference: instructions.reference,
      title: instructions.title,
      status: instructions.status,
    })
    .from(defectInstructionLinks)
    .innerJoin(instructions, eq(instructions.id, defectInstructionLinks.instructionId))
    .where(
      and(
        eq(defectInstructionLinks.defectId, defectId),
        isNull(instructions.deletedAt),
        inArray(instructions.visibility, scope.visibilities),
        scope.includeDrafts ? undefined : ne(instructions.status, 'draft'),
      ),
    );
}

/** How many records each visit has, among those the viewer may see. Records not tied to a visit are not counted. */
export async function countBySiteVisit(projectId: string, visibilities: Visibility[], executor: DbExecutor = db): Promise<Record<string, number>> {
  if (visibilities.length === 0) return {};
  const rows = await executor
    .select({ siteVisitId: defects.siteVisitId, total: sql<number>`count(*)::int` })
    .from(defects)
    .where(and(eq(defects.projectId, projectId), isNull(defects.deletedAt), isNotNull(defects.siteVisitId), inArray(defects.visibility, visibilities)))
    .groupBy(defects.siteVisitId);
  return Object.fromEntries(rows.map((row) => [row.siteVisitId as string, row.total]));
}

/** The status of a visit in this project, or null. Used to protect records of a completed visit. */
export async function siteVisitStatus(projectId: string, siteVisitId: string, executor: DbExecutor = db): Promise<string | null> {
  const [row] = await executor.select({ status: siteVisits.status }).from(siteVisits).where(and(eq(siteVisits.id, siteVisitId), eq(siteVisits.projectId, projectId), isNull(siteVisits.deletedAt))).limit(1);
  return row?.status ?? null;
}
