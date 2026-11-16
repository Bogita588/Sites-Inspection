import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { getAccessSummary } from '../authorization/index.js';
import { projectHasClerkOfWorks } from '../projects/index.js';
import * as repo from './oversight.repository.js';
import type { SummaryQuery } from './oversight.validation.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WORST = 10;
const OLDEST = 10;

/** The calendar month asked for (UTC), or the current one: its start, the start of the next, and the start of the one before. */
function monthRange(month: string | undefined, now: Date) {
  const [year, number] = month ? month.split('-').map(Number) : [now.getUTCFullYear(), now.getUTCMonth() + 1];
  const from = new Date(Date.UTC(year!, number! - 1, 1));
  return {
    label: `${from.getUTCFullYear()}-${String(from.getUTCMonth() + 1).padStart(2, '0')}`,
    from,
    to: new Date(Date.UTC(year!, number!, 1)),
    previousFrom: new Date(Date.UTC(year!, number! - 2, 1)),
  };
}

/** The projects this person oversees: all of them for the main consultant, and the projects where a project manager holds the role. */
async function scopeFor(actor: AuthContext): Promise<string[]> {
  const access = await getAccessSummary(actor.userId);
  if (access.systemPermissions.includes('oversight:view')) return repo.allProjectIds();
  const own = access.memberships.filter((membership) => membership.permissions.includes('oversight:view')).map((membership) => membership.projectId);
  if (own.length === 0) throw new ForbiddenError();
  return own;
}

const round = (value: number | null | undefined, places = 1): number | null => (value === null || value === undefined ? null : Number(value.toFixed(places)));
const daysSince = (since: Date, now: Date): number => Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / DAY));

/**
 * The management view across the projects a person oversees: what is overdue, how fast contractors respond, where verification is
 * waiting, and how each project did in the month. Read-only, and worked out from the instructions and their audit trail.
 */
export async function summary(actor: AuthContext, query: SummaryQuery, now: Date = new Date()) {
  const projectIds = await scopeFor(actor);
  const range = monthRange(query.month, now);
  const today = now.toISOString().slice(0, 10);

  const [overdueRows, times, unacknowledged, sentBack, waiting, coWStep, pmStep, monthly] = await Promise.all([
    repo.overdue(projectIds, today),
    repo.contractorTimes(projectIds, range.from, range.to),
    repo.unacknowledgedNow(projectIds),
    repo.sentBackByContractor(projectIds, range.from, range.to),
    repo.waitingForVerification(projectIds),
    repo.medianStepHours(projectIds, { entryAction: 'instruction.submitted_for_verification', exitAction: 'instruction.site_verified' }, range.from, range.to),
    repo.medianStepHours(projectIds, { entryAction: 'instruction.site_verified', exitAction: 'instruction.completed', fromStatus: 'site_verified' }, range.from, range.to),
    repo.monthlyByProject(projectIds, range.from, range.to, range.previousFrom),
  ]);

  // Overdue, by project and the worst few.
  const overdueByProject = new Map<string, { projectId: string; reference: string; name: string; count: number; oldestDays: number }>();
  for (const row of overdueRows) {
    const entry = overdueByProject.get(row.projectId) ?? { projectId: row.projectId, reference: row.projectReference, name: row.projectName, count: 0, oldestDays: 0 };
    entry.count += 1;
    entry.oldestDays = Math.max(entry.oldestDays, row.daysLate);
    overdueByProject.set(row.projectId, entry);
  }

  // Contractors: anyone who was issued work this month, has work not yet acknowledged, or had work sent back.
  const contractors = new Map<string, { contractor: string; issued: number; medianHoursToAcknowledge: number | null; medianHoursToSubmit: number | null; unacknowledgedNow: number; sentBack: number }>();
  const contractor = (name: string) => {
    const entry = contractors.get(name) ?? { contractor: name, issued: 0, medianHoursToAcknowledge: null, medianHoursToSubmit: null, unacknowledgedNow: 0, sentBack: 0 };
    contractors.set(name, entry);
    return entry;
  };
  for (const row of times) Object.assign(contractor(row.contractor), { issued: row.issued, medianHoursToAcknowledge: round(row.medianHoursToAcknowledge), medianHoursToSubmit: round(row.medianHoursToSubmit) });
  for (const row of unacknowledged) contractor(row.contractor).unacknowledgedNow = row.n;
  for (const row of sentBack) contractor(row.contractor).sentBack = row.n;

  // Verification: who each waiting item is waiting on. Finished work waits on the clerk of works, or on the project manager when the
  // project has none; work the clerk of works has verified always waits on the project manager.
  const hasClerk = new Map<string, boolean>();
  await Promise.all([...new Set(waiting.map((row) => row.projectId))].map(async (projectId) => hasClerk.set(projectId, await projectHasClerkOfWorks(projectId))));
  const waitingItems = waiting.map((row) => ({
    instructionId: row.id,
    reference: row.reference,
    title: row.title,
    projectId: row.projectId,
    projectReference: row.projectReference,
    projectName: row.projectName,
    contractor: row.contractor,
    waitingOn: row.status === 'submitted_for_verification' && hasClerk.get(row.projectId) ? ('clerk_of_works' as const) : ('project_manager' as const),
    daysWaiting: daysSince(row.since, now),
  }));
  const step = (who: 'clerk_of_works' | 'project_manager', median: { hours: number | null; n: number }) => {
    const items = waitingItems.filter((item) => item.waitingOn === who);
    return { waitingNow: items.length, oldestDays: items.reduce((max, item) => Math.max(max, item.daysWaiting), 0), medianHoursThisMonth: round(median.hours), finishedThisMonth: median.n };
  };

  return {
    month: range.label,
    projectsCovered: projectIds.length,
    generatedAt: now.toISOString(),
    overdue: {
      total: overdueRows.length,
      projects: [...overdueByProject.values()].sort((a, b) => b.count - a.count || b.oldestDays - a.oldestDays),
      worst: overdueRows.slice(0, WORST).map((row) => ({
        instructionId: row.id,
        reference: row.reference,
        title: row.title,
        projectId: row.projectId,
        projectReference: row.projectReference,
        projectName: row.projectName,
        contractor: row.contractor,
        dueDate: row.dueDate,
        status: row.status,
        daysLate: row.daysLate,
      })),
    },
    contractors: [...contractors.values()].sort((a, b) => b.unacknowledgedNow - a.unacknowledgedNow || b.issued - a.issued || a.contractor.localeCompare(b.contractor)),
    verification: {
      clerkOfWorks: step('clerk_of_works', coWStep),
      projectManager: step('project_manager', pmStep),
      oldest: [...waitingItems].sort((a, b) => b.daysWaiting - a.daysWaiting || a.reference.localeCompare(b.reference)).slice(0, OLDEST),
    },
    monthly: monthly.map((row) => ({
      projectId: row.projectId,
      reference: row.reference,
      name: row.name,
      issued: row.issued,
      closed: row.closed,
      sentBack: row.sentBack,
      openNow: row.openNow,
      previous: { issued: row.previousIssued, closed: row.previousClosed },
    })),
  };
}
