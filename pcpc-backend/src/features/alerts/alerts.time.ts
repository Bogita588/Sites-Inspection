import type { AlertSettings } from '../settings/index.js';

// PLENG works in Nairobi, which has no daylight saving: always three hours ahead of UTC. Alerts, quiet hours and the morning summary all
// follow the clock on the wall there.
const OFFSET_MS = 3 * 3_600_000;

export interface NairobiClock {
  /** 2026-11-23 */
  date: string;
  /** Minutes since midnight. */
  minutes: number;
  /** 0 = Sunday. */
  weekday: number;
}

export function nairobi(now: Date): NairobiClock {
  const local = new Date(now.getTime() + OFFSET_MS);
  return { date: local.toISOString().slice(0, 10), minutes: local.getUTCHours() * 60 + local.getUTCMinutes(), weekday: local.getUTCDay() };
}

export const toMinutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** The moment, in real time, when this Nairobi day began. */
export function nairobiDayStart(now: Date): Date {
  const { date } = nairobi(now);
  return new Date(Date.parse(`${date}T00:00:00Z`) - OFFSET_MS);
}

/** Adds days to a day written 2026-11-23. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Whole days from one written day to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** No alerts on a quiet day, or between the quiet hours (which may run past midnight, as 19:00 to 07:00 does). */
export function isQuiet(now: Date, settings: Pick<AlertSettings, 'quietHours' | 'quietDays'>): boolean {
  const clock = nairobi(now);
  if (settings.quietDays.includes(clock.weekday)) return true;
  const from = toMinutes(settings.quietHours.from);
  const to = toMinutes(settings.quietHours.to);
  if (from === to) return false;
  return from < to ? clock.minutes >= from && clock.minutes < to : clock.minutes >= from || clock.minutes < to;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 2027-01-15 -> 15 Jan 2027 */
export function dayText(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  return year && month && day ? `${day} ${MONTHS[month - 1]} ${year}` : value;
}
