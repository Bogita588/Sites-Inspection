import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { disciplines } from '../../database/schema/disciplines.js';
import { projectOrganisations } from '../../database/schema/projects.js';
import { instructionResponses, instructions, observations, siteVisits } from '../../database/schema/site-operations.js';
import type { InstructionStatus, Visibility } from '../../shared/constants/database.js';

export type InstructionRow = typeof instructions.$inferSelect;
export type NewInstruction = typeof instructions.$inferInsert;

export async function insertInstruction(values: NewInstruction, executor: DbExecutor = db): Promise<InstructionRow> {
  const [row] = await executor.insert(instructions).values(values).returning();
  if (!row) throw new Error('Instruction insert returned no row');
  return row;
}

export async function findInstruction(projectId: string, id: string, executor: DbExecutor = db): Promise<InstructionRow | null> {
  const [row] = await executor
    .select()
    .from(instructions)
    .where(and(eq(instructions.id, id), eq(instructions.projectId, projectId), isNull(instructions.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listInstructions(
  projectId: string,
  scope: { visibilities: Visibility[]; includeDrafts: boolean; authorId?: string },
  filter: { status?: InstructionStatus | undefined; instructionType?: string | undefined; siteVisitId?: string | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
): Promise<InstructionRow[]> {
  if (scope.visibilities.length === 0) return [];
  return executor
    .select()
    .from(instructions)
    .where(
      and(
        eq(instructions.projectId, projectId),
        isNull(instructions.deletedAt),
        inArray(instructions.visibility, scope.visibilities),
        scope.includeDrafts ? undefined : or(ne(instructions.status, 'draft'), scope.authorId ? eq(instructions.createdBy, scope.authorId) : undefined),
        filter.status ? eq(instructions.status, filter.status) : undefined,
        filter.instructionType ? eq(instructions.instructionType, filter.instructionType) : undefined,
        filter.siteVisitId ? eq(instructions.siteVisitId, filter.siteVisitId) : undefined,
      ),
    )
    .orderBy(desc(instructions.createdAt), desc(instructions.id))
    .limit(page.limit)
    .offset(page.offset);
}

/** Amends an issued instruction: bumps the version and the amendment count. Null when the version is stale or it is a draft. */
export async function amendInstruction(
  projectId: string,
  id: string,
  expectedVersion: number,
  changes: Partial<NewInstruction>,
  executor: DbExecutor = db,
): Promise<InstructionRow | null> {
  const [row] = await executor
    .update(instructions)
    .set({ ...changes, updatedAt: new Date(), version: sql`${instructions.version} + 1`, amendmentCount: sql`${instructions.amendmentCount} + 1` })
    .where(and(eq(instructions.id, id), eq(instructions.projectId, projectId), eq(instructions.version, expectedVersion), ne(instructions.status, 'draft'), isNull(instructions.deletedAt)))
    .returning();
  return row ?? null;
}

/** Compare-and-set on status. Null means someone else moved it first. */
export async function transitionInstruction(
  projectId: string,
  id: string,
  from: InstructionStatus,
  to: InstructionStatus,
  changes: Partial<NewInstruction>,
  executor: DbExecutor = db,
): Promise<InstructionRow | null> {
  const [row] = await executor
    .update(instructions)
    .set({ ...changes, status: to, updatedAt: new Date(), version: sql`${instructions.version} + 1` })
    .where(
      and(
        eq(instructions.id, id),
        eq(instructions.projectId, projectId),
        eq(instructions.status, from),
        isNull(instructions.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}

/** Edits a draft. Null when it is no longer a draft or the version is stale. */
export async function updateDraft(
  projectId: string,
  id: string,
  expectedVersion: number,
  changes: Partial<NewInstruction>,
  executor: DbExecutor = db,
): Promise<InstructionRow | null> {
  const [row] = await executor
    .update(instructions)
    .set({ ...changes, updatedAt: new Date(), version: sql`${instructions.version} + 1` })
    .where(
      and(
        eq(instructions.id, id),
        eq(instructions.projectId, projectId),
        eq(instructions.status, 'draft'),
        eq(instructions.version, expectedVersion),
        isNull(instructions.deletedAt),
      ),
    )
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

export async function findDisciplineByKey(key: string, executor: DbExecutor = db) {
  const [row] = await executor.select({ id: disciplines.id }).from(disciplines).where(eq(disciplines.key, key)).limit(1);
  return row ?? null;
}

export async function insertResponse(
  values: typeof instructionResponses.$inferInsert,
  executor: DbExecutor = db,
) {
  const [row] = await executor.insert(instructionResponses).values(values).returning();
  if (!row) throw new Error('Response insert returned no row');
  return row;
}

export async function listResponses(instructionId: string, executor: DbExecutor = db) {
  return executor
    .select()
    .from(instructionResponses)
    .where(eq(instructionResponses.instructionId, instructionId))
    .orderBy(asc(instructionResponses.createdAt), asc(instructionResponses.id));
}

/** How many records each visit has, among those the viewer may see. Records not tied to a visit are not counted. */
export async function countBySiteVisit(projectId: string, visibilities: Visibility[], filter: { includeDrafts: boolean; authorId?: string }, executor: DbExecutor = db): Promise<Record<string, number>> {
  if (visibilities.length === 0) return {};
  const rows = await executor
    .select({ siteVisitId: instructions.siteVisitId, total: sql<number>`count(*)::int` })
    .from(instructions)
    .where(
      and(
        eq(instructions.projectId, projectId),
        isNull(instructions.deletedAt),
        isNotNull(instructions.siteVisitId),
        inArray(instructions.visibility, visibilities),
        filter.includeDrafts ? undefined : or(ne(instructions.status, 'draft'), filter.authorId ? eq(instructions.createdBy, filter.authorId) : undefined),
      ),
    )
    .groupBy(instructions.siteVisitId);
  return Object.fromEntries(rows.map((row) => [row.siteVisitId as string, row.total]));
}

/** The status of a visit in this project, or null. */
export async function siteVisitStatus(projectId: string, siteVisitId: string, executor: DbExecutor = db): Promise<string | null> {
  const [row] = await executor.select({ status: siteVisits.status }).from(siteVisits).where(and(eq(siteVisits.id, siteVisitId), eq(siteVisits.projectId, projectId), isNull(siteVisits.deletedAt))).limit(1);
  return row?.status ?? null;
}
