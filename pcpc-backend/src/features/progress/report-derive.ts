/** Numbers PCPC works out for the weekly report. The author never types these and the browser's copy is never trusted. */
import { INCIDENT_CATEGORIES, type ReportContent } from './report-template.js';

const pad = (n: number): string => String(n).padStart(2, '0');
const mondayOf = (date: string): number => {
  const d = new Date(`${date}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  return d.getTime() - back * 86_400_000;
};

/** Week 1 is the week (Monday to Sunday) holding the project's planned start; null when the project has no start date. */
export function weekNumber(plannedStart: string | null, periodStart: string): number | null {
  if (!plannedStart) return null;
  return Math.max(1, Math.round((mondayOf(periodStart) - mondayOf(plannedStart)) / (7 * 86_400_000)) + 1);
}

/** RPT + two-digit week + period-end date, for example RPT03.21.11.2026. */
export function documentNumber(week: number, periodEnd: string): string {
  const [year, month, day] = periodEnd.split('-');
  return `RPT${pad(week)}.${day}.${month}.${year}`;
}

interface DayEntry { counts: Record<string, number>; men: number; women: number; pwd: number; plant: number }

/** Per-day and whole-week labour totals, and the number of visitors listed. */
export function labourTotals(content: ReportContent) {
  const days = ((content.sections.labour?.['days'] ?? {}) as Record<string, DayEntry>);
  const perDay = Object.entries(days)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, entry]) => ({ date, total: Object.values(entry.counts).reduce((sum, n) => sum + n, 0), men: entry.men, women: entry.women, pwd: entry.pwd, plant: entry.plant }));
  const sum = (field: 'total' | 'men' | 'women' | 'pwd') => perDay.reduce((total, d) => total + d[field], 0);
  const visitors = content.sections.visitors?.['items'];
  return { perDay, week: { total: sum('total'), men: sum('men'), women: sum('women'), pwd: sum('pwd') }, visitorCount: Array.isArray(visitors) ? visitors.length : 0 };
}

type Counts = Record<(typeof INCIDENT_CATEGORIES)[number], number>;
const emptyCounts = (): Counts => Object.fromEntries(INCIDENT_CATEGORIES.map((c) => [c, 0])) as Counts;

export function countIncidents(content: ReportContent): Counts {
  const counts = emptyCounts();
  const rows = content.sections.incidents?.['items'];
  if (Array.isArray(rows)) for (const row of rows as { category: keyof Counts }[]) counts[row.category] += 1;
  return counts;
}

/** Incidents in this report, and to date (this report plus the author's earlier reports on the project). */
export function incidentTotals(current: ReportContent, earlier: ReportContent[]) {
  const thisWeek = countIncidents(current);
  const toDate = { ...thisWeek };
  for (const content of earlier) {
    const counts = countIncidents(content);
    for (const key of Object.keys(toDate) as (keyof Counts)[]) toDate[key] += counts[key];
  }
  return { thisWeek, toDate };
}

export interface TargetLine { id: string; name: string; percent: number | null; previousTarget: number | null; deviation: number | null; nextTarget: number | null }

/**
 * Targets and deviation for each activity: what was promised last week (the author's previous report), what was done, and the gap
 * (done minus promised, so a negative figure is behind). The next target is the author's own entry. Computed here, never typed.
 */
export function targetLines(content: ReportContent, earlier: ReportContent[]): TargetLine[] {
  const activities = (content.sections.activities?.['items'] ?? []) as { id: string; name: string; percent: number | null }[];
  const targetsOf = (c: ReportContent | undefined): Map<string, number> => new Map(((c?.sections.targets?.['items'] ?? []) as { id: string; nextTarget: number }[]).map((t) => [t.id, t.nextTarget]));
  const promised = targetsOf(earlier[0]);
  const next = targetsOf(content);
  return activities.map((a) => {
    const previousTarget = promised.get(a.id) ?? null;
    return { id: a.id, name: a.name, percent: a.percent, previousTarget, deviation: a.percent !== null && previousTarget !== null ? Math.round((a.percent - previousTarget) * 10) / 10 : null, nextTarget: next.get(a.id) ?? null };
  });
}
