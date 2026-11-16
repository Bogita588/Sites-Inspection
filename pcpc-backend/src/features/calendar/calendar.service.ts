import type { AuthContext } from '../../shared/types/express-auth.js';
import { getAccessSummary, getVisibleVisibilities } from '../authorization/index.js';
import * as repo from './calendar.repository.js';
import type { CalendarQuery } from './calendar.validation.js';

const DAY = 86_400_000;
const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY);
const dayOf = (moment: Date) => moment.toISOString().slice(0, 10);

/** The planned end moved on by the days of extension granted. Null while the project has no planned end. */
export const revisedEnd = (plannedEnd: string | null, extensionDays: number): string | null =>
  plannedEnd && extensionDays > 0 ? dayOf(addDays(plannedEnd, extensionDays)) : plannedEnd;

/**
 * What is happening between two days, across the projects the person can see: where each project starts and ends, the open
 * inspections that are scheduled, and the deadlines of issued instructions. Read-only. Each part follows the rule that already governs
 * it: inspections need site_visit:view on the project, deadlines need instruction:view and only the audiences the person may see.
 */
export async function calendar(actor: AuthContext, query: CalendarQuery) {
  const access = await getAccessSummary(actor.userId);
  // The main consultant holds these permissions system-wide, so sees every project. Everyone else sees the projects they are on.
  const seesAll = access.systemPermissions.includes('project:view');
  const memberships = access.memberships;
  let projectIds = seesAll ? await repo.allProjectIds() : [...new Set(memberships.map((m) => m.projectId))];
  if (query.projectId) projectIds = projectIds.filter((id) => id === query.projectId);

  const mayInspect = (projectId: string) => access.systemPermissions.includes('site_visit:view') || memberships.some((m) => m.projectId === projectId && m.permissions.includes('site_visit:view'));
  const mayInstruct = (projectId: string) => access.systemPermissions.includes('instruction:view') || memberships.some((m) => m.projectId === projectId && m.permissions.includes('instruction:view'));

  // A day either side, so an inspection near midnight is never lost to a time zone. The screen places each one on the viewer's own day.
  const from = addDays(query.from, -1);
  const until = addDays(query.to, 2);
  const now = Date.now();
  const today = dayOf(new Date(now));

  const history = query.history === true;
  const deadlinesFor = (finished: boolean) =>
    Promise.all(
      projectIds.filter(mayInstruct).map(async (projectId) => {
        const visibilities = await getVisibleVisibilities(actor.userId, 'instruction:view', projectId);
        return repo.instructionDeadlines(projectId, visibilities, dayOf(from), dayOf(addDays(query.to, 1)), undefined, finished);
      }),
    );

  const [projects, inspections, deadlines, pastInspections, pastDeadlines] = await Promise.all([
    repo.projectDates(projectIds),
    repo.scheduledInspections(projectIds.filter(mayInspect), from, until),
    deadlinesFor(false),
    // History is only fetched when asked for: closed inspections and finished instructions.
    history ? repo.scheduledInspections(projectIds.filter(mayInspect), from, until, undefined, true) : Promise.resolve([]),
    history ? deadlinesFor(true) : Promise.resolve([]),
  ]);

  const events = [
    ...inspections.map((row) => ({
      kind: 'inspection' as const,
      /** The moment it is scheduled for. */
      date: row.scheduledAt!.toISOString(),
      projectId: row.projectId,
      entityId: row.id,
      reference: row.reference,
      title: row.purpose,
      status: row.status,
      detail: row.locationText,
      overdue: row.scheduledAt!.getTime() < now,
    })),
    ...deadlines.flat().map((row) => ({
      kind: 'instruction_due' as const,
      /** The deadline, a calendar day (YYYY-MM-DD). */
      date: row.dueDate!,
      projectId: row.projectId,
      entityId: row.id,
      reference: row.reference,
      title: row.title,
      status: row.status,
      detail: null,
      overdue: row.dueDate! < today,
    })),
    ...pastInspections.map((row) => ({
      kind: 'inspection_done' as const,
      date: row.scheduledAt!.toISOString(),
      projectId: row.projectId,
      entityId: row.id,
      reference: row.reference,
      title: row.purpose,
      status: row.status,
      detail: row.locationText,
      overdue: false,
    })),
    ...pastDeadlines.flat().map((row) => ({
      kind: 'instruction_done' as const,
      date: row.dueDate!,
      projectId: row.projectId,
      entityId: row.id,
      reference: row.reference,
      title: row.title,
      status: row.status,
      detail: null,
      overdue: false,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  return {
    from: query.from,
    to: query.to,
    projects: projects.map((project) => ({
      id: project.id,
      reference: project.reference,
      name: project.name,
      start: project.plannedStartDate,
      plannedEnd: project.plannedEndDate,
      revisedEnd: revisedEnd(project.plannedEndDate, project.extensionDays),
      extensionDays: project.extensionDays,
    })),
    events,
  };
}
