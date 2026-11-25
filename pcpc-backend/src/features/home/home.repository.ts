import { and, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { instructionResponses, instructions, siteVisits, suggestions } from '../../database/schema/site-operations.js';
import { projects } from '../../database/schema/projects.js';
import { LEGACY_OPEN_VISIT_STATUSES } from '../../shared/constants/database.js';

/** An inspection is open while its SIM page can be written on. Older rows may still say "requested" or "approved". */
const OPEN = ['open', ...LEGACY_OPEN_VISIT_STATUSES];

/** Every project that is not deleted: for the people who see all of them (the main consultant). */
export async function allProjectIds(executor: DbExecutor = db): Promise<string[]> {
  const rows = await executor.select({ id: projects.id }).from(projects).where(isNull(projects.deletedAt));
  return rows.map((row) => row.id);
}

/** The open inspections of these projects, those with a date first (soonest first), then the rest (newest first). */
export async function openInspections(projectIds: string[], limit: number, executor: DbExecutor = db) {
  if (projectIds.length === 0) return [];
  return executor
    .select({
      id: siteVisits.id,
      projectId: siteVisits.projectId,
      projectName: projects.name,
      projectReference: projects.reference,
      reference: siteVisits.reference,
      visitType: siteVisits.visitType,
      status: siteVisits.status,
      purpose: siteVisits.purpose,
      locationText: siteVisits.locationText,
      scheduledAt: siteVisits.scheduledAt,
      createdAt: siteVisits.createdAt,
    })
    .from(siteVisits)
    .innerJoin(projects, sql`${projects.id} = ${siteVisits.projectId}`)
    .where(and(inArray(siteVisits.projectId, projectIds), inArray(siteVisits.status, OPEN), isNull(siteVisits.deletedAt)))
    .orderBy(sql`${siteVisits.scheduledAt} asc nulls last`, sql`${siteVisits.createdAt} desc`)
    .limit(limit);
}

/** How many inspections are open in each of these projects. */
export async function openInspectionCounts(projectIds: string[], executor: DbExecutor = db): Promise<Map<string, number>> {
  if (projectIds.length === 0) return new Map();
  const rows = await executor
    .select({ projectId: siteVisits.projectId, n: sql<number>`count(*)::int` })
    .from(siteVisits)
    .where(and(inArray(siteVisits.projectId, projectIds), inArray(siteVisits.status, OPEN), isNull(siteVisits.deletedAt)))
    .groupBy(siteVisits.projectId);
  return new Map(rows.map((row) => [row.projectId, Number(row.n)]));
}

/** The instructions of a project in these statuses and shown to these audiences: which ones, and the inspection each belongs to. */
export async function listInstructionRows(projectId: string, statuses: string[], visibilities: string[], executor: DbExecutor = db): Promise<{ id: string; siteVisitId: string | null }[]> {
  if (statuses.length === 0 || visibilities.length === 0) return [];
  return executor
    .select({ id: instructions.id, siteVisitId: instructions.siteVisitId })
    .from(instructions)
    .where(and(sql`${instructions.projectId} = ${projectId}`, inArray(instructions.status, statuses), inArray(instructions.visibility, visibilities), isNull(instructions.deletedAt)));
}

/**
 * Instructions this person wrote that the contractor has asked a question about and nobody has answered yet: the latest of the
 * question and reply entries is a question. Instructions in `excludeStatuses` are left out so nothing is counted twice.
 */
export async function listOpenClarificationRows(projectId: string, authorId: string, visibilities: string[], excludeStatuses: string[], executor: DbExecutor = db): Promise<{ id: string; siteVisitId: string | null }[]> {
  if (visibilities.length === 0) return [];
  return executor
    .select({ id: instructions.id, siteVisitId: instructions.siteVisitId })
    .from(instructions)
    .where(
      and(
        sql`${instructions.projectId} = ${projectId}`,
        sql`${instructions.createdBy} = ${authorId}`,
        inArray(instructions.visibility, visibilities),
        isNull(instructions.deletedAt),
        sql`${instructions.status} not in ('draft', 'withdrawn', 'completed')`,
        excludeStatuses.length > 0 ? sql`${instructions.status} not in (${sql.join(excludeStatuses.map((status) => sql`${status}`), sql`, `)})` : undefined,
        sql`(select r.kind from ${instructionResponses} r where r.instruction_id = ${instructions.id} and r.kind in ('clarification_request', 'clarification_reply') order by r.created_at desc, r.id desc limit 1) = 'clarification_request'`,
      ),
    );
}

/** Suggestions still waiting for a decision on a project: they wait on whoever may decide (the project manager). */
export async function countSubmittedSuggestions(projectId: string, visibilities: string[], executor: DbExecutor = db): Promise<number> {
  if (visibilities.length === 0) return 0;
  const [row] = await executor
    .select({ n: sql<number>`count(*)::int` })
    .from(suggestions)
    .where(and(sql`${suggestions.projectId} = ${projectId}`, sql`${suggestions.status} = 'submitted'`, inArray(suggestions.visibility, visibilities), isNull(suggestions.deletedAt)));
  return row?.n ?? 0;
}
