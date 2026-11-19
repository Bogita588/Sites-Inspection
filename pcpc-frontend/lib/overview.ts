import { formatDate, formatPercent } from '@/lib/format';
import type { ApiActivityEntry, ApiProjectOverview, ApiWaitingItem, OverviewViewKind } from '@/types/api';

export interface Kpi {
  key: string;
  label: string;
  value: string;
  note: string;
  /** Where the tile leads, under the project. */
  path?: string;
  tone?: 'warning' | 'danger';
}

/** Those who work through instructions under Progress; the rest read them under Site inspection. */
const worksUnderProgress = (view: OverviewViewKind): boolean => view === 'project_manager' || view === 'clerk_of_works' || view === 'contractor';

export const instructionPath = (view: OverviewViewKind, id?: string): string => `${worksUnderProgress(view) ? '/progress/instructions' : '/sim/instructions'}${id ? `?open=${id}` : ''}`;

/** Where a waiting item is dealt with, under the project. */
export function waitingPath(view: OverviewViewKind, item: ApiWaitingItem): string {
  if (item.kind === 'instruction') return instructionPath(view, item.id);
  if (item.kind === 'report') return `/reports/${item.id}`;
  if (item.kind === 'request') return '/reports';
  if (item.kind === 'extension') return '/progress';
  return `/sim/suggestions?open=${item.id}`;
}

/** Where an activity line leads, under the project. */
export function activityPath(view: OverviewViewKind, entry: ApiActivityEntry): string {
  if (entry.entityType === 'instruction') return instructionPath(view, entry.entityId);
  if (entry.entityType === 'progress_report') return `/reports/${entry.entityId}`;
  return `/sim/${entry.entityId}`;
}

const ACTIVITY_TEXT: Record<string, string> = {
  'instruction.issued': 'issued',
  'instruction.acknowledged': 'acknowledged',
  'instruction.submitted': 'submitted for checking',
  'instruction.site_verified': 'verified on site',
  'instruction.completed': 'completed',
  'instruction.reopened': 'reopened',
  'instruction.withdrawn': 'withdrawn',
  'progress_report.submitted': 'sent',
  'progress_report.signed_off': 'signed off',
  'progress_report.returned': 'sent back',
  'site_visit.opened': 'opened',
  'site_visit.closed': 'closed',
};

const NOUN: Record<string, string> = { instruction: 'Instruction', progress_report: 'Report', site_visit: 'Inspection' };

/** "Instruction INS-0012 acknowledged": the line says what happened; who and when go beside it. */
export function activitySummary(entry: ApiActivityEntry): string {
  const verb = ACTIVITY_TEXT[entry.action] ?? entry.action.replace(/^[^.]*\./, '').replace(/_/g, ' ');
  return `${NOUN[entry.entityType] ?? 'Record'} ${entry.reference ?? ''} ${verb}`.replace(/\s+/g, ' ').trim();
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/**
 * The four tiles at the top, by role. A tile is left out when the person may not see what it counts: the client gets no overdue
 * figure, and the Project Lead, on whom nothing waits, is shown the reports waiting for the project manager instead.
 */
export function kpisFor(data: ApiProjectOverview): Kpi[] {
  const kpis: Kpi[] = [];
  const view = data.view;
  const overdueTotal = data.overdue ? data.overdue.instructions + data.overdue.requests : null;

  if (data.waiting) kpis.push({ key: 'waiting', label: 'Awaiting you', value: String(data.waiting.total), note: data.waiting.total === 0 ? 'Nothing needs you' : 'Need your action', path: worksUnderProgress(view) ? '/progress/instructions' : '/sim/instructions', ...(data.waiting.total > 0 ? { tone: 'warning' as const } : {}) });
  else if (view === 'lead' && data.reports) kpis.push({ key: 'signoff', label: 'Reports to sign off', value: String(data.reports.awaitingSignOff), note: 'Waiting for the project manager', path: '/reports' });
  else if (view === 'client' && data.inspections) kpis.push({ key: 'visits', label: 'Open inspections', value: String(data.inspections.open), note: data.inspections.lastClosedAt ? `Last closed ${formatDate(data.inspections.lastClosedAt)}` : 'None closed yet', path: '/sim' });

  if (overdueTotal !== null) kpis.push({ key: 'overdue', label: 'Overdue', value: String(overdueTotal), note: overdueTotal === 0 ? 'Nothing is late' : [data.overdue!.instructions > 0 && count(data.overdue!.instructions, 'instruction', 'instructions'), data.overdue!.requests > 0 && count(data.overdue!.requests, 'report', 'reports')].filter(Boolean).join(' · '), path: worksUnderProgress(view) ? '/progress/instructions' : '/sim/instructions', ...(overdueTotal > 0 ? { tone: 'danger' as const } : {}) });

  if (data.inspections && view !== 'client') kpis.push({ key: 'visits', label: 'Open inspections', value: String(data.inspections.open), note: data.inspections.lastClosedAt ? `Last closed ${formatDate(data.inspections.lastClosedAt)}` : 'None closed yet', path: '/sim' });

  if (data.progress) {
    const verified = data.progress.verified?.percent ?? null;
    kpis.push({ key: 'verified', label: 'Verified progress', value: verified === null ? '–' : formatPercent(verified), note: verified === null ? 'Not signed off yet' : `Signed off in ${data.progress.verified!.reference}`, path: '/progress' });
  }
  if (view === 'client' && data.reports) kpis.push({ key: 'signed', label: 'Reports signed off', value: String(data.reports.signedOff), note: 'Shared with you', path: '/reports' });
  return kpis.slice(0, 4);
}

export const GROUP_LABEL: Record<keyof NonNullable<ApiProjectOverview['instructions']>['groups'], string> = {
  issued: 'Issued',
  inProgress: 'In progress',
  awaitingVerification: 'Awaiting verification',
  completed: 'Completed',
  paused: 'Paused or withdrawn',
};

/** Widths for the stacked bar, in whole percent; a group with work never shrinks to nothing. */
export function stackWidths(groups: Record<string, number>): Record<string, number> {
  const total = Object.values(groups).reduce((a, b) => a + b, 0);
  if (total === 0) return Object.fromEntries(Object.keys(groups).map((key) => [key, 0]));
  return Object.fromEntries(Object.entries(groups).map(([key, value]) => [key, value === 0 ? 0 : Math.max(2, Math.round((value / total) * 100))]));
}
