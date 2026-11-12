/** Small pure calculations behind the progress summary. Dates are plain 'YYYY-MM-DD' strings, counted in UTC days. */

/** How far through its original programme a project should be today, 0 to 100, one decimal. Null without both dates. */
export function plannedPercent(start: string | null, end: string | null, today: string): number | null {
  if (!start || !end) return null;
  const from = Date.parse(`${start}T00:00:00Z`);
  const to = Date.parse(`${end}T00:00:00Z`);
  const now = Date.parse(`${today}T00:00:00Z`);
  if (!(to > from)) return null;
  const share = ((now - from) / (to - from)) * 100;
  return Math.round(Math.min(100, Math.max(0, share)) * 10) / 10;
}

/** A date moved by a number of days. */
export function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** Two percentages are the same figure when they agree to the two decimals they are stored with. */
export const samePercent = (a: number, b: number): boolean => Math.abs(a - b) < 0.005;
