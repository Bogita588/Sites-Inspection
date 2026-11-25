import { and, gte, inArray, isNull, lt, notInArray, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { projects } from '../../database/schema/projects.js';
import { extensionRequests } from '../../database/schema/progress.js';
import { instructions, siteVisits } from '../../database/schema/site-operations.js';
import { LEGACY_OPEN_VISIT_STATUSES } from '../../shared/constants/database.js';

/** An inspection is open while its SIM page can be written on. Older rows may still say "requested" or "approved". */
const OPEN = ['scheduled', 'open', ...LEGACY_OPEN_VISIT_STATUSES];
/** An instruction stops having a deadline that matters once it is finished or withdrawn; drafts are not yet issued. */
const NO_DEADLINE = ['draft', 'completed', 'withdrawn'];

export const allProjectIds = async (executor: DbExecutor = db): Promise<string[]> =>
  (await executor.select({ id: projects.id }).from(projects).where(isNull(projects.deletedAt))).map((row) => row.id);

/** The projects with their planned dates and the days of extension granted so far. */
export async function projectDates(projectIds: string[], executor: DbExecutor = db) {
  if (projectIds.length === 0) return [];
  return executor
    .select({
      id: projects.id,
      reference: projects.reference,
      name: projects.name,
      plannedStartDate: projects.plannedStartDate,
      plannedEndDate: projects.plannedEndDate,
      extensionDays: sql<number>`coalesce((select sum(e.granted_days) from ${extensionRequests} e where e.project_id = projects.id and e.status = 'granted' and e.deleted_at is null), 0)::int`,
    })
    .from(projects)
    .where(and(inArray(projects.id, projectIds), isNull(projects.deletedAt)))
    .orderBy(projects.name);
}

/** Inspections scheduled between two moments: the open ones, or with `finished` the closed ones (history). */
export async function scheduledInspections(projectIds: string[], from: Date, until: Date, executor: DbExecutor = db, finished = false) {
  if (projectIds.length === 0) return [];
  return executor
    .select({
      id: siteVisits.id,
      projectId: siteVisits.projectId,
      reference: siteVisits.reference,
      purpose: siteVisits.purpose,
      status: siteVisits.status,
      visitType: siteVisits.visitType,
      locationText: siteVisits.locationText,
      scheduledAt: siteVisits.scheduledAt,
    })
    .from(siteVisits)
    .where(and(inArray(siteVisits.projectId, projectIds), finished ? notInArray(siteVisits.status, OPEN) : inArray(siteVisits.status, OPEN), isNull(siteVisits.deletedAt), gte(siteVisits.scheduledAt, from), lt(siteVisits.scheduledAt, until)))
    .orderBy(siteVisits.scheduledAt);
}

/** Issued instructions of one project, for these audiences, with a deadline between two days (inclusive). */
export async function instructionDeadlines(projectId: string, visibilities: string[], from: string, to: string, executor: DbExecutor = db, finished = false) {
  if (visibilities.length === 0) return [];
  return executor
    .select({
      id: instructions.id,
      projectId: instructions.projectId,
      reference: instructions.reference,
      title: instructions.title,
      status: instructions.status,
      dueDate: instructions.dueDate,
    })
    .from(instructions)
    .where(
      and(
        sql`${instructions.projectId} = ${projectId}`,
        inArray(instructions.visibility, visibilities),
        isNull(instructions.deletedAt),
        finished
          ? sql`${instructions.status} = 'completed'`
          : sql`${instructions.status} not in (${sql.join(NO_DEADLINE.map((status) => sql`${status}`), sql`, `)})`,
        sql`${instructions.dueDate} between ${from}::date and ${to}::date`,
      ),
    )
    .orderBy(instructions.dueDate);
}
