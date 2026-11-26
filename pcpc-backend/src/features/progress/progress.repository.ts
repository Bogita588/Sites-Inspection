import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { extensionRequests, progressRecommendations, progressReports, reportRequests } from '../../database/schema/progress.js';
import { roles } from '../../database/schema/access-control.js';
import { organisationLogos, organisations } from '../../database/schema/organisations.js';
import { projectMembers, projectOrganisations, projects } from '../../database/schema/projects.js';
import { instructions, siteVisits } from '../../database/schema/site-operations.js';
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

// ---- structured weekly reports ---------------------------------------------

/** The author's earlier sent weekly reports on the project that ended before the given date, newest first. */
export async function earlierTemplateReports(projectId: string, authorId: string, before: string, executor: DbExecutor = db): Promise<ReportRow[]> {
  return executor
    .select()
    .from(progressReports)
    .where(
      and(
        eq(progressReports.projectId, projectId),
        eq(progressReports.createdBy, authorId),
        isNotNull(progressReports.templateVersion),
        inArray(progressReports.status, ['submitted', 'signed_off']),
        lt(progressReports.periodEnd, before),
        isNull(progressReports.deletedAt),
      ),
    )
    .orderBy(desc(progressReports.periodEnd));
}

/** Whether the author already has a weekly report starting on this date. */
export async function authorHasTemplateReport(projectId: string, authorId: string, periodStart: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: progressReports.id })
    .from(progressReports)
    .where(and(eq(progressReports.projectId, projectId), eq(progressReports.createdBy, authorId), eq(progressReports.periodStart, periodStart), isNotNull(progressReports.templateVersion), isNull(progressReports.deletedAt)))
    .limit(1);
  return row !== undefined;
}

// ---- the Monday request -----------------------------------------------------

/** Active projects that have an active clerk of works, with a project manager to stand as the person who asked. */
export async function projectsNeedingWeeklyRequest(executor: DbExecutor = db): Promise<{ projectId: string; managerId: string }[]> {
  const rows = await executor
    .selectDistinct({ projectId: projectMembers.projectId, managerId: projectMembers.userId })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .where(and(eq(roles.key, 'project_manager'), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt), eq(projects.status, 'active'), isNull(projects.deletedAt),
      sql`exists (select 1 from ${projectMembers} cm inner join ${roles} cr on cr.id = cm.role_id where cm.project_id = ${projectMembers.projectId} and cm.status = 'active' and cm.deleted_at is null and cr.key = 'clerk_of_works')`));
  // One manager per project is enough.
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.projectId) ? false : (seen.add(r.projectId), true)));
}

export async function weeklyRequestExists(projectId: string, periodStart: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: reportRequests.id })
    .from(reportRequests)
    .where(and(eq(reportRequests.projectId, projectId), eq(reportRequests.requestedFromRole, 'clerk_of_works'), eq(reportRequests.kind, 'weekly'), eq(reportRequests.periodStart, periodStart)))
    .limit(1);
  return row !== undefined;
}

// ---- the printed report -----------------------------------------------------

/** What the printed weekly report needs about the project: its name and scope, the parties and their logos, the contractor and the manager. */
export async function printContext(projectId: string, executor: DbExecutor = db) {
  const [project] = await executor.select({ name: projects.name, reference: projects.reference, scope: projects.description }).from(projects).where(eq(projects.id, projectId)).limit(1);
  const parties = await executor
    .select({ role: projectOrganisations.projectRole, name: organisations.name, type: organisations.type, logoType: organisationLogos.contentType, logoData: organisationLogos.data })
    .from(projectOrganisations)
    .innerJoin(organisations, eq(organisations.id, projectOrganisations.organisationId))
    .leftJoin(organisationLogos, eq(organisationLogos.organisationId, organisations.id))
    .where(and(eq(projectOrganisations.projectId, projectId), isNull(projectOrganisations.deletedAt)))
    .orderBy(projectOrganisations.createdAt);
  const party = (row: (typeof parties)[number] | undefined) => (row ? { name: row.name, logo: row.logoType && row.logoData ? { contentType: row.logoType, data: row.logoData } : null } : null);
  const [manager] = await executor
    .select({ name: users.fullName })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.projectId, projectId), eq(roles.key, 'project_manager'), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt)))
    .limit(1);
  return {
    project: project ?? { name: '', reference: '', scope: null },
    client: party(parties.find((p) => p.role === 'client')),
    consultant: party(parties.find((p) => p.role === 'consultant' && p.type === 'pleng') ?? parties.find((p) => p.role === 'consultant')),
    contractorName: parties.find((p) => p.role === 'contractor')?.name ?? '',
    managerName: manager?.name ?? '',
  };
}

/** The period as moments in Nairobi: from the start of its first day to the start of the day after its last. */
const nairobiRange = (periodStart: string, periodEnd: string): { from: Date; to: Date } => ({
  from: new Date(`${periodStart}T00:00:00+03:00`),
  to: new Date(new Date(`${periodEnd}T00:00:00+03:00`).getTime() + 86_400_000),
});

/** The site instructions issued on the project during the period (never drafts), oldest first. */
export async function instructionsIssuedIn(projectId: string, periodStart: string, periodEnd: string, executor: DbExecutor = db): Promise<{ id: string; reference: string; title: string; issuedAt: Date }[]> {
  const { from, to } = nairobiRange(periodStart, periodEnd);
  const rows = await executor
    .select({ id: instructions.id, reference: instructions.reference, title: instructions.title, issuedAt: instructions.issuedAt })
    .from(instructions)
    .where(and(eq(instructions.projectId, projectId), isNull(instructions.deletedAt), isNotNull(instructions.issuedAt), gte(instructions.issuedAt, from), lt(instructions.issuedAt, to)))
    .orderBy(instructions.issuedAt);
  return rows.flatMap((row) => (row.issuedAt ? [{ ...row, issuedAt: row.issuedAt }] : []));
}

/** The inspections closed on the project during the period, oldest first. */
export async function inspectionsClosedIn(projectId: string, periodStart: string, periodEnd: string, executor: DbExecutor = db): Promise<{ id: string; reference: string; purpose: string; closedAt: Date }[]> {
  const { from, to } = nairobiRange(periodStart, periodEnd);
  const rows = await executor
    .select({ id: siteVisits.id, reference: siteVisits.reference, purpose: siteVisits.purpose, closedAt: siteVisits.completedAt })
    .from(siteVisits)
    .where(and(eq(siteVisits.projectId, projectId), isNull(siteVisits.deletedAt), eq(siteVisits.status, 'closed'), isNotNull(siteVisits.completedAt), gte(siteVisits.completedAt, from), lt(siteVisits.completedAt, to)))
    .orderBy(siteVisits.completedAt);
  return rows.flatMap((row) => (row.closedAt ? [{ ...row, closedAt: row.closedAt }] : []));
}

/** The optional sections of the weekly report that the project manager has switched on for the project. */
export async function reportSectionsOf(projectId: string, executor: DbExecutor = db): Promise<string[]> {
  const [row] = await executor.select({ sections: projects.reportSections }).from(projects).where(eq(projects.id, projectId)).limit(1);
  return row?.sections ?? [];
}

export async function setReportSections(projectId: string, sections: string[], executor: DbExecutor = db): Promise<void> {
  await executor.update(projects).set({ reportSections: sections, updatedAt: new Date(), version: sql`${projects.version} + 1` }).where(and(eq(projects.id, projectId), isNull(projects.deletedAt)));
}
