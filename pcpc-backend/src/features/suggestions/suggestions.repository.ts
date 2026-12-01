import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { instructions, siteVisits, suggestions } from '../../database/schema/site-operations.js';
import type { Visibility } from '../../shared/constants/database.js';

export type SuggestionRow = typeof suggestions.$inferSelect;
export type NewSuggestion = typeof suggestions.$inferInsert;

export async function insertSuggestion(values: NewSuggestion, executor: DbExecutor = db): Promise<SuggestionRow> {
  const [row] = await executor.insert(suggestions).values(values).returning();
  if (!row) throw new Error('Suggestion insert returned no row');
  return row;
}

export async function findSuggestion(projectId: string, id: string, executor: DbExecutor = db): Promise<SuggestionRow | null> {
  const [row] = await executor
    .select()
    .from(suggestions)
    .where(and(eq(suggestions.id, id), eq(suggestions.projectId, projectId), isNull(suggestions.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listSuggestions(
  projectId: string,
  visibilities: Visibility[],
  filter: { siteVisitId?: string | undefined; status?: string | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
): Promise<SuggestionRow[]> {
  if (visibilities.length === 0) return [];
  return executor
    .select()
    .from(suggestions)
    .where(
      and(
        eq(suggestions.projectId, projectId),
        isNull(suggestions.deletedAt),
        inArray(suggestions.visibility, visibilities),
        filter.siteVisitId ? eq(suggestions.siteVisitId, filter.siteVisitId) : undefined,
        filter.status ? eq(suggestions.status, filter.status) : undefined,
      ),
    )
    .orderBy(desc(suggestions.createdAt), desc(suggestions.id))
    .limit(page.limit)
    .offset(page.offset);
}

/** Compare-and-set: only a suggestion still waiting can be decided. Null means it was already decided (or the version moved). */
export async function decide(
  projectId: string,
  id: string,
  changes: { status: string; decisionReason: string | null; decidedBy: string; writerId?: string | null; visibility?: string },
  executor: DbExecutor = db,
): Promise<SuggestionRow | null> {
  const [row] = await executor
    .update(suggestions)
    .set({ ...changes, decidedAt: new Date(), updatedAt: new Date(), version: sql`${suggestions.version} + 1` })
    .where(and(eq(suggestions.id, id), eq(suggestions.projectId, projectId), eq(suggestions.status, 'submitted'), isNull(suggestions.deletedAt)))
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

export async function countBySiteVisit(projectId: string, visibilities: Visibility[], executor: DbExecutor = db): Promise<Record<string, number>> {
  if (visibilities.length === 0) return {};
  const rows = await executor
    .select({ siteVisitId: suggestions.siteVisitId, total: sql<number>`count(*)::int` })
    .from(suggestions)
    .where(and(eq(suggestions.projectId, projectId), isNull(suggestions.deletedAt), isNotNull(suggestions.siteVisitId), inArray(suggestions.visibility, visibilities)))
    .groupBy(suggestions.siteVisitId);
  return Object.fromEntries(rows.map((row) => [row.siteVisitId as string, row.total]));
}

/** Has an instruction been written from this suggestion (a draft counts: someone is on it)? A withdrawn one does not. */
export async function hasInstruction(projectId: string, suggestionId: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: instructions.id })
    .from(instructions)
    .where(and(eq(instructions.projectId, projectId), eq(instructions.suggestionId, suggestionId), isNull(instructions.deletedAt), sql`${instructions.status} <> 'withdrawn'`))
    .limit(1);
  return Boolean(row);
}

/** Compare-and-set: directs an approved suggestion to a writer (or back to the project manager with null). */
export async function setWriter(projectId: string, id: string, writerId: string | null, executor: DbExecutor = db): Promise<SuggestionRow | null> {
  const [row] = await executor
    .update(suggestions)
    .set({ writerId, updatedAt: new Date(), version: sql`${suggestions.version} + 1` })
    .where(and(eq(suggestions.id, id), eq(suggestions.projectId, projectId), eq(suggestions.status, 'accepted'), isNull(suggestions.deletedAt)))
    .returning();
  return row ?? null;
}
