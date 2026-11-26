/**
 * The clerk of works' weekly report (template version 1, after PLENG's RPT01): the sections, what each one holds, and when it counts
 * as complete. One definition drives the form (served to the frontend), the server's checks and, later, the PDF. A report stores the
 * version it was written against, so changing this file never alters an old report.
 */
import { z } from 'zod';

export const TEMPLATE_VERSION = 1;

export const INCIDENT_CATEGORIES = ['fatality', 'lost_time_injury', 'medical_treatment', 'first_aid', 'near_miss', 'property_or_environmental_damage', 'fire_or_dangerous_occurrence', 'other'] as const;
export const WEATHER_CHOICES = ['sunny', 'cloudy', 'light_rain', 'heavy_rain', 'windy', 'other'] as const;
export const PPE_STATES = ['compliant', 'partly', 'not'] as const;
export const DEFAULT_PPE = ['Safety helmets', 'Safety boots', 'Reflective jackets', 'Gloves', 'Goggles', 'Harnesses'] as const;

export type SectionKey =
  | 'intro' | 'activities' | 'summary' | 'materials' | 'qualityChecks' | 'qualityAssurance' | 'instructions' | 'visitors' | 'matters'
  | 'labour' | 'weather' | 'ehsTraining' | 'hazards' | 'ppe' | 'emergencyPlan' | 'incidents' | 'photos'
  | 'meetings' | 'rfis' | 'variations' | 'equipment' | 'targets';

export type SectionKind = 'targets' | 'text' | 'activities' | 'summary' | 'rows' | 'bullets' | 'day-grid' | 'day-choice' | 'checklist' | 'photos';
export type SectionSource = 'typed' | 'carried';
export type SectionStatus = 'not_started' | 'in_progress' | 'complete';

export interface SectionDefinition {
  key: SectionKey;
  number: string;
  title: string;
  kind: SectionKind;
  source: SectionSource;
  /** An optional section does not hold up submission. */
  required: boolean;
  /** Part of the form only on a project whose project manager has switched it on (see OPTIONAL_KEYS). */
  optional?: boolean;
}

export const SECTIONS: readonly SectionDefinition[] = [
  { key: 'intro', number: '1.1', title: 'Introduction', kind: 'text', source: 'typed', required: false },
  { key: 'activities', number: '1.2', title: 'Physical progress', kind: 'activities', source: 'carried', required: true },
  { key: 'summary', number: '1.3', title: 'Work progress summary', kind: 'summary', source: 'typed', required: true },
  { key: 'targets', number: '1.4', title: 'Targets and deviation', kind: 'targets', source: 'typed', required: false, optional: true },
  { key: 'materials', number: '2.1', title: 'Materials brought to site', kind: 'rows', source: 'typed', required: true },
  { key: 'qualityChecks', number: '2.2', title: 'Quality checks', kind: 'bullets', source: 'typed', required: true },
  { key: 'qualityAssurance', number: '2.3', title: 'Quality assurance', kind: 'bullets', source: 'typed', required: true },
  { key: 'instructions', number: '3.1', title: 'Site instructions', kind: 'rows', source: 'typed', required: false },
  { key: 'visitors', number: '3.2', title: 'Visitors on site', kind: 'rows', source: 'typed', required: true },
  { key: 'matters', number: '3.3', title: 'Matters arising', kind: 'bullets', source: 'typed', required: true },
  { key: 'meetings', number: '3.4', title: 'Site meetings', kind: 'rows', source: 'typed', required: false, optional: true },
  { key: 'rfis', number: '3.5', title: 'Requests for information', kind: 'rows', source: 'typed', required: false, optional: true },
  { key: 'variations', number: '3.6', title: 'Variations', kind: 'rows', source: 'typed', required: false, optional: true },
  { key: 'labour', number: '4.1', title: 'Labour record', kind: 'day-grid', source: 'carried', required: true },
  { key: 'equipment', number: '4.2', title: 'Equipment on site', kind: 'rows', source: 'typed', required: false, optional: true },
  { key: 'weather', number: '5', title: 'Weather', kind: 'day-choice', source: 'typed', required: true },
  { key: 'ehsTraining', number: '6.1', title: 'EHS training', kind: 'rows', source: 'typed', required: true },
  { key: 'hazards', number: '6.2', title: 'Hazard identification and observation', kind: 'rows', source: 'carried', required: true },
  { key: 'ppe', number: '6.3', title: 'Personal protective equipment', kind: 'checklist', source: 'carried', required: true },
  { key: 'emergencyPlan', number: '6.4', title: 'Emergency preparedness and response plan', kind: 'text', source: 'carried', required: true },
  { key: 'incidents', number: '6.5', title: 'Health and safety incidents', kind: 'rows', source: 'typed', required: true },
  { key: 'photos', number: '7', title: 'Progress photographs', kind: 'photos', source: 'typed', required: true },
];

/** The sections a project manager may switch on for a project. Everything else is always part of the report. */
export const OPTIONAL_KEYS = SECTIONS.filter((section) => section.optional).map((section) => section.key);

/** The sections a report on a project shows: the always-there ones and the optional ones that are switched on. */
export const sectionsFor = (enabled: readonly string[]): SectionDefinition[] => SECTIONS.filter((section) => !section.optional || enabled.includes(section.key));

/** What a section's check may need to know about the report it belongs to. */
export interface SectionContext {
  periodStart: string;
  periodEnd: string;
}

/** Every date from start to end, Sundays left out (the working week is Monday to Saturday). */
export function workingDays(start: string, end: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (cursor <= last && days.length < 62) {
    if (cursor.getUTCDay() !== 0) days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

// ---- section shapes ----------------------------------------------------------------------------------------------

const text = (max: number) => z.string().trim().max(max);
const line = (max = 300) => z.string().trim().min(1).max(max);
const day = z.iso.date();
const count = z.number().int().min(0).max(999);

const bullets = z.object({ none: z.boolean(), bullets: z.array(line()).max(30) }).strict();
const noneOr = <T extends z.ZodType>(item: T) => z.object({ none: z.boolean(), items: z.array(item).max(60) }).strict();

const activity = z
  .object({
    id: z.string().trim().min(1).max(40),
    name: line(160),
    /** 0 to 100. Zero is "not started". */
    percent: z.number().min(0).max(100).nullable(),
    /** Last week's figure, shown beside the new one. Set by the system when the report is started. */
    previousPercent: z.number().min(0).max(100).nullable().default(null),
    status: text(500).default(''),
  })
  .strict();

const dayEntry = z
  .object({
    counts: z.record(z.string().min(1).max(80), count),
    men: count,
    women: count,
    /** People with disabilities, counted inside men and women. */
    pwd: count,
    plant: count,
  })
  .strict();

const weatherEntry = z
  .object({ morning: z.enum(WEATHER_CHOICES), afternoon: z.enum(WEATHER_CHOICES), hoursLost: z.number().min(0).max(24), note: text(200).default('') })
  .strict();

export const SECTION_SCHEMAS: Record<Exclude<SectionKey, 'photos'>, z.ZodType> = {
  intro: z.object({ text: text(1000) }).strict(),
  activities: z.object({ items: z.array(activity).max(60) }).strict(),
  summary: z.object({ bullets: z.array(line()).max(30), overallPercent: z.number().min(0).max(100).nullable() }).strict(),
  materials: noneOr(z.object({ material: line(120), unit: line(20), quantity: z.number().gt(0).max(1_000_000), note: text(200).default('') }).strict()),
  qualityChecks: bullets,
  qualityAssurance: bullets,
  instructions: z.object({ items: z.array(z.object({ date: day, text: line(500) }).strict()).max(60) }).strict(),
  visitors: noneOr(z.object({ date: day, name: line(120), role: text(120).default(''), organisation: text(120).default('') }).strict()),
  matters: bullets,
  labour: z.object({ trades: z.array(line(80)).max(40), days: z.record(day, dayEntry) }).strict(),
  weather: z.object({ days: z.record(day, weatherEntry) }).strict(),
  ehsTraining: noneOr(z.object({ date: day, topic: line(200), trained: count }).strict()),
  hazards: noneOr(z.object({ hazard: line(300), control: line(300), status: z.enum(['open', 'controlled']) }).strict()),
  ppe: z.object({ items: z.array(z.object({ item: line(80), state: z.enum(PPE_STATES), note: text(200).default('') }).strict()).max(30) }).strict(),
  emergencyPlan: z.object({ unchanged: z.boolean(), update: text(2000) }).strict(),
  incidents: noneOr(z.object({ date: day, category: z.enum(INCIDENT_CATEGORIES), what: line(1000), action: text(1000).default('') }).strict()),
  /** The target for next week, per activity (the activity's id). Last week's target and the deviation are worked out, never typed. */
  targets: z.object({ items: z.array(z.object({ id: z.string().trim().min(1).max(40), nextTarget: z.number().min(0).max(100) }).strict()).max(60) }).strict(),
  meetings: noneOr(z.object({ date: day, subject: line(200), notes: line(1000) }).strict()),
  rfis: noneOr(z.object({ date: day, subject: line(300), responded: z.union([day, z.literal('')]).default('') }).strict()),
  variations: noneOr(z.object({ reference: text(60).default(''), description: line(500), effect: text(300).default('') }).strict()),
  equipment: noneOr(z.object({ name: line(120), number: z.number().int().min(1).max(999), work: text(200).default(''), hours: z.number().min(0).max(168) }).strict()),
};

type Data = Record<string, unknown>;
const items = (data: Data): unknown[] => (Array.isArray(data['items']) ? (data['items'] as unknown[]) : []);

/** Rules beyond the shape of a section: sums that must agree, dates that must fall inside the period. Returns a message, or null. */
export function crossCheck(key: SectionKey, data: Data, context: SectionContext): string | null {
  const inside = (value: unknown): boolean => typeof value === 'string' && value >= context.periodStart && value <= context.periodEnd;
  if (key === 'labour') {
    const days = (data['days'] ?? {}) as Record<string, { counts: Record<string, number>; men: number; women: number; pwd: number }>;
    const trades = new Set((data['trades'] as string[]) ?? []);
    for (const [date, entry] of Object.entries(days)) {
      if (!inside(date)) return `${date} is outside the report period`;
      for (const trade of Object.keys(entry.counts)) if (!trades.has(trade)) return `${trade} is not one of the trades`;
      const total = Object.values(entry.counts).reduce((sum, n) => sum + n, 0);
      if (entry.men + entry.women !== total) return `On ${date}, men plus women (${entry.men + entry.women}) must equal the trades total (${total})`;
      if (entry.pwd > entry.men + entry.women) return `On ${date}, people with disabilities cannot be more than the people who worked`;
    }
  }
  if (key === 'weather') for (const date of Object.keys((data['days'] ?? {}) as object)) if (!inside(date)) return `${date} is outside the report period`;
  if (key === 'visitors' || key === 'ehsTraining' || key === 'incidents' || key === 'instructions' || key === 'meetings' || key === 'rfis') {
    for (const item of items(data)) if (!inside((item as { date?: string }).date)) return `A date is outside the report period`;
  }
  if ((key === 'materials' || key === 'visitors' || key === 'ehsTraining' || key === 'incidents' || key === 'qualityChecks' || key === 'qualityAssurance' || key === 'matters' || key === 'hazards' || key === 'meetings' || key === 'rfis' || key === 'variations' || key === 'equipment') && data['none'] === true) {
    if (items(data).length > 0 || (Array.isArray(data['bullets']) && data['bullets'].length > 0)) return 'Say "none this week" or list entries, not both';
  }
  return null;
}

// ---- completeness ------------------------------------------------------------------------------------------------

export interface ReportContent {
  sections: Partial<Record<SectionKey, Data>>;
  saved: SectionKey[];
}

export function readContent(raw: unknown): ReportContent {
  const value = (raw ?? {}) as Partial<ReportContent>;
  return { sections: value.sections ?? {}, saved: Array.isArray(value.saved) ? value.saved : [] };
}

/** Whether a saved section holds everything it must. */
function holdsEnough(key: SectionKey, data: Data, context: SectionContext): boolean {
  const listed = (key2: string) => Array.isArray(data[key2]) && (data[key2] as unknown[]).length > 0;
  switch (key) {
    case 'intro': case 'instructions': return true;
    case 'targets': return items(data).length > 0;
    case 'activities': return items(data).length > 0 && items(data).every((a) => (a as { percent: number | null }).percent !== null);
    case 'summary': return listed('bullets') && data['overallPercent'] !== null && data['overallPercent'] !== undefined;
    case 'qualityChecks': case 'qualityAssurance': case 'matters': return data['none'] === true || listed('bullets');
    case 'materials': case 'visitors': case 'ehsTraining': case 'hazards': case 'incidents': case 'meetings': case 'rfis': case 'variations': case 'equipment': return data['none'] === true || items(data).length > 0;
    case 'labour': return Object.keys((data['days'] ?? {}) as object).length > 0;
    case 'weather': {
      const entered = (data['days'] ?? {}) as Record<string, unknown>;
      return workingDays(context.periodStart, context.periodEnd).every((date) => entered[date] !== undefined);
    }
    case 'ppe': return items(data).length > 0;
    case 'emergencyPlan': return data['unchanged'] === true || String(data['update'] ?? '').length >= 3;
    case 'photos': return false;
  }
}

/** The state of every section. Photos live in the attachment store, so their count comes in from outside. */
export function completeness(content: ReportContent, context: SectionContext, photoCount: number, sections: readonly SectionDefinition[] = SECTIONS): Record<SectionKey, SectionStatus> {
  const result = {} as Record<SectionKey, SectionStatus>;
  for (const section of sections) {
    if (section.key === 'photos') {
      result.photos = photoCount > 0 ? 'complete' : 'not_started';
      continue;
    }
    if (!content.saved.includes(section.key)) {
      result[section.key] = 'not_started';
      continue;
    }
    result[section.key] = holdsEnough(section.key, content.sections[section.key] ?? {}, context) ? 'complete' : 'in_progress';
  }
  return result;
}

/** The required sections that are not yet complete, in report order. */
export function missingRequired(status: Record<SectionKey, SectionStatus>): SectionDefinition[] {
  return SECTIONS.filter((section) => section.required && status[section.key] !== 'complete');
}

/** The service's own typed check of one section: shape, then the rules across its parts. Returns the cleaned data or a message. */
export function checkSection(key: SectionKey, input: unknown, context: SectionContext): { ok: true; data: Data } | { ok: false; message: string } {
  if (key === 'photos') return { ok: false, message: 'Photographs are added as files, not saved here' };
  const parsed = SECTION_SCHEMAS[key].safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, message: `${issue?.path.join(' › ') || 'Section'}: ${issue?.message ?? 'not valid'}` };
  }
  const data = parsed.data as Data;
  const problem = crossCheck(key, data, context);
  return problem ? { ok: false, message: problem } : { ok: true, data };
}

/** What a new report starts with when the author has no earlier report: standard protective equipment, nothing else. */
export function initialContent(): ReportContent {
  return { sections: { ppe: { items: DEFAULT_PPE.map((item) => ({ item, state: 'compliant', note: '' })) }, emergencyPlan: { unchanged: true, update: '' } }, saved: [] };
}
