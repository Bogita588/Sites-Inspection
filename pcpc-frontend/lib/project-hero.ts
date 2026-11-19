import type { PhaseHistoryEntry, ProjectPhase } from '@/types/api';

const DAY = 86_400_000;
const dayNumber = (iso: string): number => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);

/** When the current phase began and how many days ago, from PLENG's phase history. Nothing when the history is not available. */
export function phaseSince(history: PhaseHistoryEntry[] | undefined, phase: ProjectPhase, today: string): { date: string; days: number } | null {
  const entry = [...(history ?? [])]
    .filter((item) => item.toPhase === phase)
    .sort((a, b) => (a.effectiveDate === b.effectiveDate ? b.recordedAt.localeCompare(a.recordedAt) : b.effectiveDate.localeCompare(a.effectiveDate)))[0];
  if (!entry) return null;
  return { date: entry.effectiveDate, days: Math.max(0, dayNumber(today) - dayNumber(entry.effectiveDate)) };
}

export type TimelineState = { kind: 'none' } | { kind: 'upcoming'; startsInDays: number } | { kind: 'running'; day: number; of: number; percent: number } | { kind: 'passed'; daysOver: number };

/** Where "today" sits between the planned start and the planned finish. Only a description of the dates: it never judges the project. */
export function timelineState(start: string | null, end: string | null, today: string): TimelineState {
  if (!start || !end) return { kind: 'none' };
  const s = dayNumber(start);
  const e = dayNumber(end);
  const t = dayNumber(today);
  if (e < s) return { kind: 'none' };
  if (t < s) return { kind: 'upcoming', startsInDays: s - t };
  if (t > e) return { kind: 'passed', daysOver: t - e };
  const of = e - s + 1;
  return { kind: 'running', day: t - s + 1, of, percent: Math.round(((t - s + 1) / of) * 100) };
}
