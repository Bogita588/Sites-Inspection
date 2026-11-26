/**
 * lib/weekly-report.ts
 *
 * The rules behind the clerk of works' weekly report form, free of screens so they can be tested alone. The server is the authority
 * (it checks every section again and works out every total); these helpers only let the form show the same answer before saving.
 */
import type { ApiProgressReportDetail, SectionData, SectionKey, SectionStatus } from '@/types/api';

export const STATUS_LABEL: Record<SectionStatus, string> = { not_started: 'Not started', in_progress: 'In progress', complete: 'Complete' };
export const STATUS_TONE: Record<SectionStatus, 'neutral' | 'warning' | 'success'> = { not_started: 'neutral', in_progress: 'warning', complete: 'success' };

export const WEATHER_LABEL: Record<string, string> = { sunny: 'Sunny', cloudy: 'Cloudy', light_rain: 'Light rain', heavy_rain: 'Heavy rain', windy: 'Windy', other: 'Other' };
export const PPE_LABEL: Record<string, string> = { compliant: 'Compliant', partly: 'Partly', not: 'Not compliant' };
export const INCIDENT_LABEL: Record<string, string> = {
  fatality: 'Fatality',
  lost_time_injury: 'Lost-time injury',
  medical_treatment: 'Medical treatment',
  first_aid: 'First aid',
  near_miss: 'Near miss',
  property_or_environmental_damage: 'Property or environmental damage',
  fire_or_dangerous_occurrence: 'Fire or dangerous occurrence',
  other: 'Other',
};

const DAY = 86_400_000;
const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);
const shortDay = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const longDay = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
export const dayShort = (iso: string): string => shortDay.format(parse(iso));
export const dayLong = (iso: string): string => longDay.format(parse(iso));

/** Every date in the period except Sundays (the working week is Monday to Saturday). */
export function workingDays(start: string, end: string): string[] {
  const days: string[] = [];
  for (let t = parse(start).getTime(); t <= parse(end).getTime() && days.length < 62; t += DAY) {
    if (new Date(t).getUTCDay() !== 0) days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

/** The day the "Today" shortcuts work on: today when it falls in the period, otherwise the nearest working day of it. */
export function dayForToday(days: string[], today: string): string {
  if (days.length === 0) return today;
  if (days.includes(today)) return today;
  if (today > days[days.length - 1]!) return days[days.length - 1]!;
  return days.find((d) => d >= today) ?? days[0]!;
}

/** Today's date on this device, as YYYY-MM-DD. */
export const todayIso = (now: Date = new Date()): string => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** Monday to Saturday of the current week, for starting this week's report. */
export function thisWeek(today: Date = new Date()): { periodStart: string; periodEnd: string } {
  const day = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const back = (day.getUTCDay() + 6) % 7;
  const monday = day.getTime() - back * DAY;
  return { periodStart: new Date(monday).toISOString().slice(0, 10), periodEnd: new Date(monday + 5 * DAY).toISOString().slice(0, 10) };
}

export interface LabourDay { counts: Record<string, number>; men: number; women: number; pwd: number; plant: number }

export const toCount = (text: string): number => {
  const n = Number.parseInt(text.trim(), 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 999) : 0;
};

export const tradesTotal = (day: Pick<LabourDay, 'counts'>): number => Object.values(day.counts).reduce((sum, n) => sum + n, 0);

/** What is wrong with a day of labour, in plain words, or null. Mirrors the server's rule. */
export function labourProblem(day: LabourDay): string | null {
  const total = tradesTotal(day);
  if (day.men + day.women !== total) return `Men plus women is ${day.men + day.women}, but the trades add up to ${total}. They must be the same.`;
  if (day.pwd > day.men + day.women) return 'People with disabilities cannot be more than the people who worked.';
  return null;
}

export const isEmptyDay = (day: LabourDay): boolean => tradesTotal(day) === 0 && day.men === 0 && day.women === 0 && day.pwd === 0 && day.plant === 0;

/** How many sections are complete, out of how many are required. */
export function progressCount(report: ApiProgressReportDetail, required: Set<SectionKey>): { done: number; total: number } {
  const status = report.completeness;
  const keys = [...required];
  return { done: status ? keys.filter((k) => status[k] === 'complete').length : 0, total: keys.length };
}

/** What a section holds, in a few words for the list: for example "3 of 5 activities updated". */
export function sectionNote(key: SectionKey, data: SectionData | undefined, derived: ApiProgressReportDetail['derived']): string {
  if (key === 'photos') return derived ? `${derived.photoCount} photo${derived.photoCount === 1 ? '' : 's'}` : '';
  if (!data) return '';
  const list = (field: string) => (Array.isArray(data[field]) ? (data[field] as unknown[]).length : 0);
  if (data['none'] === true) return 'None this week';
  switch (key) {
    case 'activities': {
      const items = (data['items'] as { percent: number | null }[] | undefined) ?? [];
      return items.length ? `${items.filter((a) => a.percent !== null).length} of ${items.length} activities updated` : '';
    }
    case 'summary': return typeof data['overallPercent'] === 'number' ? `Overall ${data['overallPercent']}%` : '';
    case 'labour': return `${Object.keys((data['days'] as object | undefined) ?? {}).length} day(s) entered`;
    case 'weather': return `${Object.keys((data['days'] as object | undefined) ?? {}).length} day(s) entered`;
    case 'emergencyPlan': return data['unchanged'] === true ? 'Unchanged' : 'Updated';
    case 'intro': return String(data['text'] ?? '') ? 'Extra paragraph added' : '';
    default: {
      const n = list('items') || list('bullets');
      return n ? `${n} entr${n === 1 ? 'y' : 'ies'}` : '';
    }
  }
}

/** The text a bulleted list holds once empty lines are dropped. */
export const cleanLines = (lines: string[]): string[] => lines.map((l) => l.trim()).filter((l) => l.length > 0);
