/**
 * lib/progress.ts
 *
 * The rules behind the field report forms, free of screens so they can be tested alone: what a form may contain, what is wrong with
 * it, what request it becomes (only what changed), and the rules for signing off a report and deciding a request for time.
 */

import type { ApiProgressReport, ReportPayload, WorkItem } from '@/types/api';

export interface WorkItemForm {
  name: string;
  percent: string;
}

export interface ReportForm {
  periodStart: string;
  periodEnd: string;
  narrative: string;
  /** Text, so a half-typed "4" or "42." is never in the way. Empty means not given yet. */
  percent: string;
  workItems: WorkItemForm[];
  delays: string;
  files: File[];
  /** Set when the report answers a request from the project manager. */
  requestId?: string;
}

const isoDay = (date: Date): string => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** The month that contains `today`: the usual reporting period. */
export function defaultPeriod(today: Date = new Date()): { start: string; end: string } {
  return { start: isoDay(new Date(today.getFullYear(), today.getMonth(), 1)), end: isoDay(new Date(today.getFullYear(), today.getMonth() + 1, 0)) };
}

export function emptyReportForm(today: Date = new Date()): ReportForm {
  const period = defaultPeriod(today);
  return { periodStart: period.start, periodEnd: period.end, narrative: '', percent: '', workItems: [], delays: '', files: [] };
}

export function formFromReport(report: ApiProgressReport): ReportForm {
  return {
    periodStart: report.periodStart,
    periodEnd: report.periodEnd,
    narrative: report.narrative,
    percent: report.reportedPercent === null ? '' : String(report.reportedPercent),
    workItems: report.workItems.map((item) => ({ name: item.name, percent: String(item.percent) })),
    delays: report.delaysConstraints ?? '',
    files: [],
  };
}

/** "42.5" gives 42.5, nothing gives null, and anything else (or outside 0 to 100) is invalid. A comma works as the decimal mark. */
export function parsePercent(text: string): number | null | 'invalid' {
  const cleaned = text.trim().replace(',', '.');
  if (cleaned === '') return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(cleaned)) return 'invalid';
  const value = Number(cleaned);
  return value >= 0 && value <= 100 ? value : 'invalid';
}

const ITEM_PROBLEM = 'Each work item needs a name and a percentage from 0 to 100.';

/** What is wrong with the form, in plain words, or null when it can be saved. */
export function reportFormProblem(form: ReportForm): string | null {
  if (!form.periodStart || !form.periodEnd) return 'Say which period the report covers.';
  if (form.periodEnd < form.periodStart) return 'The period cannot end before it starts.';
  if (parsePercent(form.percent) === 'invalid') return 'The overall percentage must be a number from 0 to 100.';
  for (const item of form.workItems) {
    const blank = item.name.trim() === '' && item.percent.trim() === '';
    if (blank) continue;
    if (item.name.trim() === '' || parsePercent(item.percent) === 'invalid' || parsePercent(item.percent) === null) return ITEM_PROBLEM;
  }
  return null;
}

/** The work items that were really filled in; empty rows are ignored. */
function cleanItems(form: ReportForm): WorkItem[] {
  return form.workItems
    .filter((item) => item.name.trim() !== '' || item.percent.trim() !== '')
    .map((item) => ({ name: item.name.trim(), percent: parsePercent(item.percent) as number }));
}

export function buildReportPayload(form: ReportForm): ReportPayload {
  const percent = parsePercent(form.percent);
  return {
    ...(form.requestId ? { requestId: form.requestId } : {}),
    periodStart: form.periodStart,
    periodEnd: form.periodEnd,
    narrative: form.narrative.trim(),
    ...(typeof percent === 'number' ? { reportedPercent: percent } : {}),
    workItems: cleanItems(form),
    ...(form.delays.trim() ? { delaysConstraints: form.delays.trim() } : {}),
  };
}

export interface ReportChanges {
  periodStart?: string;
  periodEnd?: string;
  narrative?: string;
  reportedPercent?: number | null;
  workItems?: WorkItem[];
  delaysConstraints?: string | null;
}

/** Only what really changed, so an edit never overwrites more than the person touched. An emptied optional detail clears it. */
export function buildReportChanges(report: ApiProgressReport, form: ReportForm): ReportChanges {
  const changes: ReportChanges = {};
  if (form.periodStart !== report.periodStart) changes.periodStart = form.periodStart;
  if (form.periodEnd !== report.periodEnd) changes.periodEnd = form.periodEnd;
  if (form.narrative.trim() !== report.narrative) changes.narrative = form.narrative.trim();
  const percent = parsePercent(form.percent);
  if (percent !== 'invalid' && percent !== report.reportedPercent) changes.reportedPercent = percent;
  const items = cleanItems(form);
  if (JSON.stringify(items) !== JSON.stringify(report.workItems)) changes.workItems = items;
  const delays = form.delays.trim() === '' ? null : form.delays.trim();
  if (delays !== report.delaysConstraints) changes.delaysConstraints = delays;
  return changes;
}

/** Why a report cannot be sent yet, or null when it can. The server asks the same. */
export function sendProblem(report: Pick<ApiProgressReport, 'narrative' | 'reportedPercent'>): string | null {
  if (report.narrative.trim().length < 10) return 'Describe the work done in the period before sending the report.';
  if (report.reportedPercent === null) return 'Say how far along the work is before sending the report.';
  return null;
}

/** The figure the project manager is signing off: their own if they typed one, otherwise the reported figure as it stands. */
export function verifiedValue(reported: number, verifiedText: string): number | 'invalid' {
  const parsed = parsePercent(verifiedText);
  if (parsed === 'invalid') return 'invalid';
  return parsed === null ? reported : parsed;
}

const same = (a: number, b: number): boolean => Math.abs(a - b) < 0.005;

/** A different verified figure needs a reason, and both figures are kept for good. */
export function signOffProblem(input: { reported: number; verifiedText: string; reason: string }): string | null {
  const verified = verifiedValue(input.reported, input.verifiedText);
  if (verified === 'invalid') return 'The verified percentage must be a number from 0 to 100.';
  if (!same(verified, input.reported) && input.reason.trim().length < 5) return 'Say why the verified figure differs from the reported one.';
  return null;
}

export const returnProblem = (reason: string): string | null => (reason.trim().length < 5 ? 'Say what the author should correct.' : null);

export function recommendationProblem(stance: 'agree' | 'query', comment: string): string | null {
  return stance === 'query' && comment.trim().length < 3 ? 'Say what you are querying.' : null;
}

/** A whole number of days, 1 to 730, or null. */
export function parseDays(text: string): number | null {
  const cleaned = text.trim();
  if (!/^\d{1,3}$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return value >= 1 && value <= 730 ? value : null;
}

export function extensionRequestProblem(input: { daysText: string; reason: string }): string | null {
  if (parseDays(input.daysText) === null) return 'Ask for a whole number of days, from 1 to 730.';
  if (input.reason.trim().length < 10) return 'Explain what caused the delay.';
  return null;
}

/** Declining, or granting a different number of days than asked, needs a reason. */
export function extensionDecisionProblem(input: { decision: 'grant' | 'decline'; requestedDays: number; daysText: string; reason: string }): string | null {
  const reason = input.reason.trim();
  if (input.decision === 'decline') return reason.length < 5 ? 'Say why the request is declined.' : null;
  const days = input.daysText.trim() === '' ? input.requestedDays : parseDays(input.daysText);
  if (days === null) return 'Grant a whole number of days, from 1 to 730.';
  return days !== input.requestedDays && reason.length < 5 ? 'Say why a different number of days is granted.' : null;
}

/** A progress bar's width: always inside the bar, whatever the figure. */
export const barWidth = (percent: number | null | undefined): string => `${Math.min(100, Math.max(0, percent ?? 0))}%`;

/** What a report's status means for the person looking at it, in a sentence. */
export function statusNote(report: Pick<ApiProgressReport, 'status' | 'decisionReason'>, isAuthor: boolean): string {
  switch (report.status) {
    case 'draft':
      return isAuthor ? 'Only you can see this draft. Send it to the project manager when it is ready.' : 'A draft.';
    case 'returned':
      return isAuthor
        ? `The project manager sent this back${report.decisionReason ? `: ${report.decisionReason}` : '.'} Correct it and send it again.`
        : 'Returned to its author for correction.';
    case 'submitted':
      return 'Sent to the project manager, who will sign it off or send it back. It can no longer be edited.';
    case 'signed_off':
      return 'Signed off by the project manager. It is locked: corrections go in a new report.';
  }
}
