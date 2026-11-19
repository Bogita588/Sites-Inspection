import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { extensionRequests, progressRecommendations, progressReports, reportRequests } from '../../database/schema/progress.js';
import { projects } from '../../database/schema/projects.js';
import { users } from '../../database/schema/users.js';
import type { ExtensionStatus, ProgressReportStatus, ReportRequestRole, ReportRequestStatus } from '../../shared/constants/database.js';

export type ReportRow = typeof progressReports.$inferSelect;
export type NewReport = typeof progressReports.$inferInsert;
export type RecommendationRow = typeof progressRecommendations.$inferSelect;
export type RequestRow = typeof reportRequests.$inferSelect;
export type NewRequest = typeof reportRequests.$inferInsert;
export type ExtensionRow = typeof extensionRequests.$inferSelect;
export type NewExtension = typeof extensionRequests.$inferInsert;

/** Who is asking: the audiences they may see, and who they are (an author always sees their own unsent work). */
export interface Scope {
  visibilities: string[];
  viewerId: string;
  /** The contractor and the clerk of works write reports, and each sees only their own: never the other's, in any state. */
  ownOnly: boolean;
}

/**
 * What a viewer may see of a report. Sent and signed-off reports follow the audience. A draft, or a report sent back for
 * correction, is its author's own working copy and is shown to nobody else. And an author always sees their own report in
 * every state: the clerk of works belongs to the client's organisation, so a report kept to PLENG until sign-off would
 * otherwise be hidden from the person who wrote it.
 */
function visibleTo(scope: Scope) {
  if (scope.ownOnly) return eq(progressReports.createdBy, scope.viewerId);
  return or(
    and(inArray(progressReports.status, ['submitted', 'signed_off']), inArray(progressReports.visibility, scope.visibilities)),
    eq(progressReports.createdBy, scope.viewerId),
  );
}

export async function insertReport(values: NewReport, executor: DbExecutor = db): Promise<ReportRow> {
  const [row] = await executor.insert(progressReports).values(values).returning();
  return row!;
}

export async function findVisibleReport(projectId: string, id: string, scope: Scope, executor: DbExecutor = db): Promise<ReportRow | null> {
  const [row] = await executor
    .select()
    .from(progressReports)
    .where(and(eq(progressReports.id, id), eq(progressReports.projectId, projectId), isNull(progressReports.deletedAt), visibleTo(scope)))
    .limit(1);
  return row ?? null;
}

export async function listReports(
  projectId: string,
  scope: Scope,
  filters: { status?: ProgressReportStatus | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
): Promise<ReportRow[]> {
  return executor
    .select()
    .from(progressReports)
    .where(and(eq(progressReports.projectId, projectId), isNull(progressReports.deletedAt), visibleTo(scope), filters.status ? eq(progressReports.status, filters.status) : undefined))
    .orderBy(desc(progressReports.periodEnd), desc(progressReports.createdAt))
    .limit(page.limit)
    .offset(page.offset);
}

/** Compare-and-set on the version. Null means someone else changed the report first. */
export async function updateReport(id: string, expectedVersion: number, changes: Partial<NewReport>, executor: DbExecutor = db): Promise<ReportRow | null> {
  const [row] = await executor
    .update(progressReports)
    .set({ ...changes, updatedAt: new Date(), version: sql`${progressReports.version} + 1` })
    .where(and(eq(progressReports.id, id), eq(progressReports.version, expectedVersion), isNull(progressReports.deletedAt)))
    .returning();
  return row ?? null;
}

export async function insertRecommendation(values: typeof progressRecommendations.$inferInsert, executor: DbExecutor = db): Promise<RecommendationRow> {
  const [row] = await executor.insert(progressRecommendations).values(values).returning();
  return row!;
}

export async function listRecommendations(reportId: string, executor: DbExecutor = db): Promise<RecommendationRow[]> {
  return executor.select().from(progressRecommendations).where(eq(progressRecommendations.reportId, reportId)).orderBy(progressRecommendations.createdAt);
}

/** The newest sent report the viewer may see, among the given statuses (by when it was sent). */
export async function latestReport(projectId: string, scope: Scope, statuses: ProgressReportStatus[], executor: DbExecutor = db): Promise<ReportRow | null> {
  const [row] = await executor
    .select()
    .from(progressReports)
    .where(and(eq(progressReports.projectId, projectId), isNull(progressReports.deletedAt), inArray(progressReports.status, statuses), visibleTo(scope)))
    .orderBy(desc(progressReports.periodEnd), desc(progressReports.submittedAt))
    .limit(1);
  return row ?? null;
}

export async function projectDates(projectId: string, executor: DbExecutor = db): Promise<{ start: string | null; end: string | null } | null> {
  const [row] = await executor
    .select({ start: projects.plannedStartDate, end: projects.plannedEndDate })
    .from(projects)
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
    .limit(1);
  return row ?? null;
}

// ---- extensions of time ----------------------------------------------------

export async function insertExtension(values: NewExtension, executor: DbExecutor = db): Promise<ExtensionRow> {
  const [row] = await executor.insert(extensionRequests).values(values).returning();
  return row!;
}

export async function findExtension(projectId: string, id: string, executor: DbExecutor = db): Promise<ExtensionRow | null> {
  const [row] = await executor
    .select()
    .from(extensionRequests)
    .where(and(eq(extensionRequests.id, id), eq(extensionRequests.projectId, projectId), isNull(extensionRequests.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listExtensions(
  projectId: string,
  visibilities: string[],
  filters: { status?: ExtensionStatus | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
): Promise<ExtensionRow[]> {
  return executor
    .select()
    .from(extensionRequests)
    .where(
      and(
        eq(extensionRequests.projectId, projectId),
        isNull(extensionRequests.deletedAt),
        inArray(extensionRequests.visibility, visibilities),
        filters.status ? eq(extensionRequests.status, filters.status) : undefined,
      ),
    )
    .orderBy(desc(extensionRequests.createdAt))
    .limit(page.limit)
    .offset(page.offset);
}

export async function updateExtension(id: string, expectedVersion: number, changes: Partial<NewExtension>, executor: DbExecutor = db): Promise<ExtensionRow | null> {
  const [row] = await executor
    .update(extensionRequests)
    .set({ ...changes, updatedAt: new Date(), version: sql`${extensionRequests.version} + 1` })
    .where(and(eq(extensionRequests.id, id), eq(extensionRequests.version, expectedVersion), isNull(extensionRequests.deletedAt)))
    .returning();
  return row ?? null;
}

/** Days granted so far, and how many requests still wait for a decision. */
export async function extensionTotals(projectId: string, executor: DbExecutor = db): Promise<{ grantedDays: number; pending: number }> {
  const [row] = await executor
    .select({
      grantedDays: sql<number>`coalesce(sum(${extensionRequests.grantedDays}) filter (where ${extensionRequests.status} = 'granted'), 0)::int`,
      pending: sql<number>`count(*) filter (where ${extensionRequests.status} = 'requested')::int`,
    })
    .from(extensionRequests)
    .where(and(eq(extensionRequests.projectId, projectId), isNull(extensionRequests.deletedAt)));
  return { grantedDays: Number(row?.grantedDays ?? 0), pending: Number(row?.pending ?? 0) };
}

// ---- report requests -------------------------------------------------------

export async function insertRequest(values: NewRequest, executor: DbExecutor = db): Promise<RequestRow> {
  const [row] = await executor.insert(reportRequests).values(values).returning();
  return row!;
}

export async function findRequest(projectId: string, id: string, executor: DbExecutor = db): Promise<RequestRow | null> {
  const [row] = await executor.select().from(reportRequests).where(and(eq(reportRequests.id, id), eq(reportRequests.projectId, projectId))).limit(1);
  return row ?? null;
}

/** `roles` null means every request on the project (the project manager); otherwise only those addressed to the viewer's role. */
export async function listRequests(
  projectId: string,
  roles: ReportRequestRole[] | null,
  filters: { status?: ReportRequestStatus | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
): Promise<RequestRow[]> {
  if (roles !== null && roles.length === 0) return [];
  return executor
    .select()
    .from(reportRequests)
    .where(
      and(
        eq(reportRequests.projectId, projectId),
        roles === null ? undefined : inArray(reportRequests.requestedFromRole, roles),
        filters.status ? eq(reportRequests.status, filters.status) : undefined,
      ),
    )
    .orderBy(desc(reportRequests.dueDate), desc(reportRequests.createdAt))
    .limit(page.limit)
    .offset(page.offset);
}

export async function updateRequest(id: string, expectedVersion: number, changes: Partial<NewRequest>, executor: DbExecutor = db): Promise<RequestRow | null> {
  const [row] = await executor
    .update(reportRequests)
    .set({ ...changes, updatedAt: new Date(), version: sql`${reportRequests.version} + 1` })
    .where(and(eq(reportRequests.id, id), eq(reportRequests.version, expectedVersion)))
    .returning();
  return row ?? null;
}

/** The reports written for these requests that the viewer may see (an author sees their own). */
export async function reportsForRequests(requestIds: string[], scope: Scope, executor: DbExecutor = db): Promise<ReportRow[]> {
  if (requestIds.length === 0) return [];
  return executor
    .select()
    .from(progressReports)
    .where(and(inArray(progressReports.requestId, requestIds), isNull(progressReports.deletedAt), visibleTo(scope)))
    .orderBy(desc(progressReports.createdAt));
}

/** Whether a report is already under way for the request, whoever its author. */
export async function requestHasReport(requestId: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: progressReports.id })
    .from(progressReports)
    .where(and(eq(progressReports.requestId, requestId), isNull(progressReports.deletedAt)))
    .limit(1);
  return row !== undefined;
}

/** Full names for a handful of user ids, for the figures that say who wrote or signed off a report. */
export async function userNames(ids: string[], executor: DbExecutor = db): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await executor.select({ id: users.id, name: users.fullName }).from(users).where(inArray(users.id, ids));
  return new Map(rows.map((row) => [row.id, row.name]));
}
