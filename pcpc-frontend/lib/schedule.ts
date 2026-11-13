/**
 * lib/schedule.ts
 *
 * The rules behind the schedule on the first page, kept free of screens so they can be tested alone.
 *
 * Every inspection on the schedule is OPEN. What distinguishes it is its date:
 *   - today       it is scheduled for today (the strongest flag)
 *   - overdue     it was scheduled for an earlier day and is still open
 *   - upcoming    it is scheduled for a later day
 *   - open        it has no date: it is simply open, and can be written on now
 */
import type { ApiOverviewInspection } from '@/types/api';

export type ScheduleKind = 'today' | 'overdue' | 'upcoming' | 'open';

/** The calendar day of a moment, in the viewer's own time zone, as YYYY-MM-DD. */
export function dayKey(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function scheduleKind(inspection: Pick<ApiOverviewInspection, 'scheduledAt'>, now: Date = new Date()): ScheduleKind {
  if (!inspection.scheduledAt) return 'open';
  const when = dayKey(inspection.scheduledAt);
  const today = dayKey(now);
  if (when === today) return 'today';
  return when < today ? 'overdue' : 'upcoming';
}

export interface ScheduleSummary {
  /** Every open inspection. */
  open: number;
  today: number;
  overdue: number;
  upcoming: number;
  /** Open with no date. */
  undated: number;
}

export function summarise(inspections: Pick<ApiOverviewInspection, 'scheduledAt'>[], now: Date = new Date()): ScheduleSummary {
  const summary: ScheduleSummary = { open: inspections.length, today: 0, overdue: 0, upcoming: 0, undated: 0 };
  for (const inspection of inspections) {
    const kind = scheduleKind(inspection, now);
    if (kind === 'today') summary.today += 1;
    else if (kind === 'overdue') summary.overdue += 1;
    else if (kind === 'upcoming') summary.upcoming += 1;
    else summary.undated += 1;
  }
  return summary;
}

export type ScheduleFilter = 'all' | 'today' | 'scheduled' | 'open';

/** "Scheduled" is everything that has a date (upcoming or overdue), "open" is what has none. Today is its own filter. */
export function matchesFilter(inspection: Pick<ApiOverviewInspection, 'scheduledAt'>, filter: ScheduleFilter, now: Date = new Date()): boolean {
  if (filter === 'all') return true;
  const kind = scheduleKind(inspection, now);
  if (filter === 'today') return kind === 'today';
  if (filter === 'scheduled') return kind === 'upcoming' || kind === 'overdue' || kind === 'today';
  return kind === 'open';
}

/** Today's inspections first, then overdue ones (they need attention), then upcoming by date, then the undated. */
export function orderSchedule<T extends Pick<ApiOverviewInspection, 'scheduledAt' | 'createdAt'>>(inspections: T[], now: Date = new Date()): T[] {
  const rank: Record<ScheduleKind, number> = { today: 0, overdue: 1, upcoming: 2, open: 3 };
  return [...inspections].sort((a, b) => {
    const byKind = rank[scheduleKind(a, now)] - rank[scheduleKind(b, now)];
    if (byKind !== 0) return byKind;
    if (a.scheduledAt && b.scheduledAt) return a.scheduledAt.localeCompare(b.scheduledAt);
    return b.createdAt.localeCompare(a.createdAt);
  });
}
