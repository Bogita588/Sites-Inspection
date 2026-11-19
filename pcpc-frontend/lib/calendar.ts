/**
 * lib/calendar.ts
 *
 * The rules behind the calendar screen, kept free of React so they can be tested alone: which days fill a month, which day each event
 * falls on, and where each project's bar sits on the timeline. Days are YYYY-MM-DD in the viewer's own time zone.
 */
import { dayKey } from '@/lib/schedule';
import type { ApiCalendar, ApiCalendarEvent, ApiCalendarProject } from '@/types/api';

export interface MonthRef {
  year: number;
  /** 0 for January, as in Date. */
  month: number;
}

export interface GridDay {
  key: string;
  /** The day of the month, 1 to 31. */
  day: number;
  inMonth: boolean;
  /** Saturday or Sunday. */
  weekend: boolean;
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export const monthOf = (value: Date): MonthRef => ({ year: value.getFullYear(), month: value.getMonth() });
export const sameMonth = (a: MonthRef, b: MonthRef) => a.year === b.year && a.month === b.month;

export function shiftMonth(ref: MonthRef, by: number): MonthRef {
  const moved = new Date(ref.year, ref.month + by, 1);
  return monthOf(moved);
}

export const monthLabel = (ref: MonthRef) => new Date(ref.year, ref.month, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

/** Six whole weeks, Monday first, that contain the month: the leading and trailing days belong to the months either side. */
export function monthGrid(ref: MonthRef): GridDay[] {
  const first = new Date(ref.year, ref.month, 1);
  const lead = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(ref.year, ref.month, 1 - lead + index);
    const weekday = date.getDay();
    return { key: dayKey(date), day: date.getDate(), inMonth: date.getMonth() === ref.month, weekend: weekday === 0 || weekday === 6 };
  });
}

/** The days to ask the server for: the whole grid, so the leading and trailing days show their events too. */
export function gridRange(grid: GridDay[]): { from: string; to: string } {
  return { from: grid[0]!.key, to: grid[grid.length - 1]!.key };
}

export type ItemKind = 'inspection' | 'instruction_due' | 'project_start' | 'project_end' | 'inspection_done' | 'instruction_done';

/** Anything that sits on a day: an inspection, a deadline, or the day a project starts or is due to end. */
export interface CalendarItem {
  id: string;
  kind: ItemKind;
  /** The inspection or instruction it is about; the project itself for a start or an end. */
  entityId: string;
  /** The day it falls on, in the viewer's time zone. */
  day: string;
  /** HH:MM, for an inspection that has a time. */
  time: string | null;
  projectId: string;
  projectName: string;
  /** Instruction or inspection reference; the project's for a start or an end. */
  reference: string;
  title: string;
  overdue: boolean;
  detail: string | null;
}

const RANK: Record<ItemKind, number> = { project_start: 0, inspection: 1, inspection_done: 2, instruction_due: 3, instruction_done: 4, project_end: 5 };

/** An inspection falls on the day of its moment in the viewer's time zone; a deadline is already a day. */
export function eventDay(event: Pick<ApiCalendarEvent, 'kind' | 'date'>): string {
  return event.kind === 'inspection' || event.kind === 'inspection_done' ? dayKey(event.date) : event.date;
}

const timeOf = (value: string) => new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Everything on the calendar: the events from the server, plus each project's start and end. */
export function toItems(data: ApiCalendar): CalendarItem[] {
  const names = new Map(data.projects.map((project) => [project.id, project.name]));
  const items: CalendarItem[] = data.events.map((event) => ({
    id: `${event.kind}:${event.entityId}`,
    kind: event.kind,
    entityId: event.entityId,
    day: eventDay(event),
    time: event.kind === 'inspection' || event.kind === 'inspection_done' ? timeOf(event.date) : null,
    projectId: event.projectId,
    projectName: names.get(event.projectId) ?? '',
    reference: event.reference,
    title: event.title,
    overdue: event.overdue,
    detail: event.detail,
  }));
  for (const project of data.projects) {
    if (project.start) items.push({ id: `project_start:${project.id}`, kind: 'project_start', entityId: project.id, day: project.start, time: null, projectId: project.id, projectName: project.name, reference: project.reference, title: `${project.name} starts`, overdue: false, detail: null });
    const end = project.revisedEnd ?? project.plannedEnd;
    if (end) {
      const extended = project.extensionDays > 0;
      items.push({
        id: `project_end:${project.id}`,
        kind: 'project_end',
        entityId: project.id,
        day: end,
        time: null,
        projectId: project.id,
        projectName: project.name,
        reference: project.reference,
        title: `${project.name} is due to end`,
        overdue: false,
        detail: extended ? `Planned end moved on by ${project.extensionDays} ${project.extensionDays === 1 ? 'day' : 'days'}` : null,
      });
    }
  }
  return items;
}

/** The items on each day, in the order a person reads a day: starts, inspections by time, deadlines, ends. */
export function byDay(items: CalendarItem[]): Map<string, CalendarItem[]> {
  const days = new Map<string, CalendarItem[]>();
  for (const item of items) days.set(item.day, [...(days.get(item.day) ?? []), item]);
  for (const list of days.values()) list.sort((a, b) => RANK[a.kind] - RANK[b.kind] || (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title));
  return days;
}

/** Where an item opens. People who work through instructions (the contractor, the clerk of works, the project manager) do so under Progress. */
export function itemHref(item: Pick<CalendarItem, 'kind' | 'projectId' | 'entityId'>, worksUnderProgress: boolean): string {
  const project = `/projects/${item.projectId}`;
  if (item.kind === 'inspection' || item.kind === 'inspection_done') return `${project}/sim/${item.entityId}`;
  if (item.kind === 'instruction_due' || item.kind === 'instruction_done') return `${project}${worksUnderProgress ? '/progress/instructions' : '/sim/instructions'}?open=${item.entityId}`;
  return project;
}

/** The date to pre-fill a new inspection with: nine in the morning of the chosen day, as the form's date-and-time field wants it. */
export const startOfWorkingDay = (key: string) => `${key}T09:00`;

/* ----------------------------------- timelines ----------------------------------- */

export interface TimelineRow {
  id: string;
  name: string;
  reference: string;
  start: string;
  plannedEnd: string;
  revisedEnd: string;
  extensionDays: number;
  /** Percentages of the axis. */
  left: number;
  width: number;
  extensionWidth: number;
}
export interface Timeline {
  axisStart: string;
  axisEnd: string;
  /** Where today sits on the axis, or null when today is outside it. */
  today: number | null;
  rows: TimelineRow[];
  /** Projects without both dates cannot be drawn. */
  undated: ApiCalendarProject[];
}

const DAY_MS = 86_400_000;
const at = (key: string) => Date.parse(`${key}T00:00:00Z`);

/** One shared axis from the earliest start to the latest end, so projects can be compared by eye. */
export function timeline(projects: ApiCalendarProject[], today: string): Timeline {
  const dated = projects.filter((project): project is ApiCalendarProject & { start: string; plannedEnd: string } => Boolean(project.start && project.plannedEnd));
  const undated = projects.filter((project) => !(project.start && project.plannedEnd));
  if (dated.length === 0) return { axisStart: '', axisEnd: '', today: null, rows: [], undated };
  const ends = dated.map((project) => project.revisedEnd ?? project.plannedEnd);
  const axisStart = dated.map((project) => project.start).sort()[0]!;
  const axisEnd = [...ends].sort().at(-1)!;
  const span = Math.max(at(axisEnd) - at(axisStart), DAY_MS);
  const pct = (key: string) => ((at(key) - at(axisStart)) / span) * 100;
  const rows = dated.map((project) => {
    const revisedEnd = project.revisedEnd ?? project.plannedEnd;
    return {
      id: project.id,
      name: project.name,
      reference: project.reference,
      start: project.start,
      plannedEnd: project.plannedEnd,
      revisedEnd,
      extensionDays: project.extensionDays,
      left: pct(project.start),
      width: Math.max(pct(project.plannedEnd) - pct(project.start), 0.8),
      extensionWidth: Math.max(pct(revisedEnd) - pct(project.plannedEnd), 0),
    };
  });
  const todayPct = pct(today);
  return { axisStart, axisEnd, today: todayPct >= 0 && todayPct <= 100 ? todayPct : null, rows, undated };
}

/* ------------------------------------ filters ------------------------------------ */

/** What the person chose to see. `projectIds` null means every project. */
export interface CalendarFilters {
  projectIds: string[] | null;
  kinds: Record<ItemKind, boolean>;
}

export const DEFAULT_FILTERS: CalendarFilters = {
  projectIds: null,
  kinds: { inspection: true, instruction_due: true, project_start: true, project_end: true, inspection_done: false, instruction_done: false },
};

/** Past work is not loaded unless one of its two switches is on. */
export const wantsHistory = (filters: CalendarFilters) => filters.kinds.inspection_done || filters.kinds.instruction_done;

export function applyFilters(items: CalendarItem[], filters: CalendarFilters): CalendarItem[] {
  const chosen = filters.projectIds ? new Set(filters.projectIds) : null;
  return items.filter((item) => filters.kinds[item.kind] && (!chosen || chosen.has(item.projectId)));
}

const STORAGE_KEY = 'pcpc.calendar.filters.v1';

/** The saved choice, or the default when nothing is saved, storage is unavailable, or what is saved is not usable. */
export function loadFilters(): CalendarFilters {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<CalendarFilters> | null;
    if (!saved) return DEFAULT_FILTERS;
    const projectIds = Array.isArray(saved.projectIds) ? saved.projectIds.filter((id): id is string => typeof id === 'string') : null;
    const kinds = { ...DEFAULT_FILTERS.kinds };
    for (const key of Object.keys(kinds) as ItemKind[]) if (typeof saved.kinds?.[key] === 'boolean') kinds[key] = saved.kinds[key]!;
    return { projectIds, kinds };
  } catch {
    return DEFAULT_FILTERS;
  }
}

export function saveFilters(filters: CalendarFilters): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
  } catch {
    // Not saved: the choice still applies for this visit.
  }
}
