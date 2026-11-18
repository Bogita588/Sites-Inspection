/**
 * lib/report-requests.ts
 *
 * The rules behind asking for reports, free of screens so they can be tested alone. Nothing here schedules anything: it only works out
 * what to put in the form when the project manager asks for the next report after one that was answered.
 */

import type { ApiReportRequest, ReportKind } from '@/types/api';

const DAY = 24 * 60 * 60 * 1000;
const parse = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
const format = (date: Date): string => date.toISOString().slice(0, 10);
const addDays = (iso: string, days: number): string => format(new Date(parse(iso).getTime() + days * DAY));

/** The last day of the month `months` after the one containing `iso` (0 is the same month). */
function endOfMonth(iso: string, months: number): string {
  const date = parse(iso);
  return format(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months + 1, 0)));
}

/**
 * What to ask for after `previous`: the period that follows it, for the same kind of report, with the due date as far after the period
 * ends as the last one was. A special report has no pattern, so nothing is suggested for it.
 */
export function nextRequestSuggestion(previous: Pick<ApiReportRequest, 'kind' | 'periodStart' | 'periodEnd' | 'dueDate' | 'requestedFromRole'>): {
  kind: ReportKind;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
} | null {
  if (previous.kind === 'special') return null;
  const periodStart = addDays(previous.periodEnd, 1);
  const periodEnd = previous.kind === 'weekly' ? addDays(periodStart, 6) : previous.kind === 'biweekly' ? addDays(periodStart, 13) : endOfMonth(periodStart, 0);
  const lag = Math.max(0, Math.round((parse(previous.dueDate).getTime() - parse(previous.periodEnd).getTime()) / DAY));
  return { kind: previous.kind, periodStart, periodEnd, dueDate: addDays(periodEnd, lag) };
}

/** A request the project manager may still ask the next one of: it was answered or skipped (not cancelled, not still open). */
export const canAskNext = (request: Pick<ApiReportRequest, 'status' | 'kind'>): boolean => (request.status === 'submitted' || request.status === 'skipped') && request.kind !== 'special';

/** Open requests first, the most overdue at the top; the rest follow, newest first. */
export function sortRequests<T extends Pick<ApiReportRequest, 'status' | 'dueDate' | 'createdAt'>>(requests: T[]): T[] {
  const rank = (request: T) => (request.status === 'open' ? 0 : 1);
  return [...requests].sort((a, b) => rank(a) - rank(b) || (a.status === 'open' ? a.dueDate.localeCompare(b.dueDate) : b.dueDate.localeCompare(a.dueDate)) || b.createdAt.localeCompare(a.createdAt));
}

/** The period most people mean by each kind of report: the last whole week (Monday to Sunday), the two weeks before this Monday, or the last whole month. */
export function periodFor(kind: ReportKind, today: Date = new Date()): { periodStart: string; periodEnd: string; dueDate: string } {
  const day = format(new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())));
  const weekday = (parse(day).getUTCDay() + 6) % 7; // Monday is 0
  const lastSunday = addDays(day, -(weekday + 1));
  if (kind === 'monthly') {
    const previousMonthEnd = addDays(`${day.slice(0, 7)}-01`, -1);
    return { periodStart: `${previousMonthEnd.slice(0, 7)}-01`, periodEnd: previousMonthEnd, dueDate: addDays(previousMonthEnd, 5) };
  }
  if (kind === 'biweekly') return { periodStart: addDays(lastSunday, -13), periodEnd: lastSunday, dueDate: addDays(lastSunday, 2) };
  return { periodStart: addDays(lastSunday, -6), periodEnd: lastSunday, dueDate: addDays(lastSunday, 2) };
}

/** What is wrong with a request form, in plain words, or null when it can be sent. */
export function requestProblem(form: { periodStart: string; periodEnd: string; dueDate: string }): string | null {
  if (!form.periodStart || !form.periodEnd) return 'Say which period the report should cover.';
  if (form.periodEnd < form.periodStart) return 'The period cannot end before it starts.';
  if (!form.dueDate) return 'Say when the report is due.';
  return null;
}
