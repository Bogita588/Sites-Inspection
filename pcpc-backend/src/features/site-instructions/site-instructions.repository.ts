import { and, asc, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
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
  scope: { visibilities: Visibility[]; includeDrafts: boolean },
  filter: { status?: InstructionStatus | undefined; category?: string | undefined; affectsBoq?: boolean | undefined },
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
        scope.includeDrafts ? undefined : ne(instructions.status, 'draft'),
        filter.status ? eq(instructions.status, filter.status) : undefined,
        filter.category ? eq(instructions.category, filter.category) : undefined,
        filter.affectsBoq === undefined ? undefined : eq(instructions.affectsBoq, filter.affectsBoq),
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
