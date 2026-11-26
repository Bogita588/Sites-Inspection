/** What a new weekly report starts with, taken from the author's previous report so they only update it. */
import { initialContent, readContent, type ReportContent } from './report-template.js';

interface Activity { id: string; name: string; percent: number | null; previousPercent: number | null; status: string }

/**
 * Carried: activities (finished ones drop off; last week's figure is kept beside a blank new one), trades, hazards, protective
 * equipment, emergency plan. Everything typed each week starts empty, and nothing counts as saved until the author saves it.
 */
export function carryOver(previous: unknown): ReportContent {
  if (previous === null || previous === undefined) return initialContent();
  const before = readContent(previous);
  const base = initialContent();
  const activities = ((before.sections.activities?.['items'] ?? []) as Activity[])
    .filter((a) => a.percent === null || a.percent < 100)
    .map((a) => ({ id: a.id, name: a.name, percent: null, previousPercent: a.percent, status: '' }));
  const sections: ReportContent['sections'] = { ...base.sections };
  if (activities.length > 0) sections.activities = { items: activities };
  const trades = before.sections.labour?.['trades'];
  if (Array.isArray(trades) && trades.length > 0) sections.labour = { trades, days: {} };
  const hazards = before.sections.hazards;
  if (hazards && Array.isArray(hazards['items']) && hazards['items'].length > 0) sections.hazards = { none: false, items: hazards['items'] };
  if (before.sections.ppe) sections.ppe = before.sections.ppe;
  if (before.sections.emergencyPlan) sections.emergencyPlan = { ...before.sections.emergencyPlan, unchanged: true, update: '' };
  return { sections, saved: [] };
}
