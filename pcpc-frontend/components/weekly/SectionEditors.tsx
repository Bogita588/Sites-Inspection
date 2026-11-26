'use client';

import { useState, type ReactNode } from 'react';

import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Switch } from '@/components/ui/Switch';
import { INCIDENT_LABEL, PPE_LABEL, WEATHER_LABEL, cleanLines, dayLong, dayShort, isEmptyDay, labourProblem, toCount, tradesTotal, type LabourDay } from '@/lib/weekly-report';
import type { SectionData, TargetLine } from '@/types/api';

/** What every section editor is given. `onSave` throws when the save failed (the reason was already shown), so the editor keeps what was typed. */
export interface EditorProps {
  data: SectionData | undefined;
  days: string[];
  day: string;
  onDay: (day: string) => void;
  choices: { incidentCategories: string[]; weather: string[]; ppeStates: string[] };
  onSave: (data: SectionData) => Promise<void>;
  onBack: () => void;
}

const asArray = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

/** The frame every section shares: a heading, the fields, and Back / Save section at the foot. */
function Shell({ number, title, problem, saving, children, onBack, onSubmit }: { number: string; title: string; problem: string | null; saving: boolean; children: ReactNode; onBack: () => void; onSubmit: () => void }) {
  return (
    <form noValidate className="space-y-4" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
      <div>
        <p className="pcpc-eyebrow">{`Section ${number}`}</p>
        <h2 className="text-lg font-bold">{title}</h2>
      </div>
      {children}
      {problem && <p role="alert" className="rounded-md border border-danger/30 bg-danger-soft p-3 text-sm">{problem}</p>}
      <div className="sticky bottom-0 -mx-1 flex gap-2 border-t border-border bg-card px-1 pt-3">
        <button type="button" onClick={onBack} className="pcpc-btn pcpc-btn-secondary min-h-11 flex-1">Back</button>
        <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 flex-1 disabled:opacity-60">{saving ? 'Saving…' : 'Save section'}</button>
      </div>
    </form>
  );
}

/** Holds a section's saving state and its message, so each editor only says what to save. */
function useSection(onSave: EditorProps['onSave']) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function run(build: () => SectionData | string) {
    if (saving) return;
    const built = build();
    if (typeof built === 'string') return setProblem(built);
    setProblem(null);
    setSaving(true);
    try {
      await onSave(built);
    } catch {
      // The reason was shown by the save. The section stays open with everything typed.
    } finally {
      setSaving(false);
    }
  }
  return { saving, problem, run };
}

const Lines = ({ lines, onChange, label }: { lines: string[]; onChange: (next: string[]) => void; label: string }) => (
  <div className="space-y-2">
    {lines.map((line, index) => (
      <div key={index} className="flex items-start gap-2">
        <textarea className="pcpc-input h-auto min-h-11 flex-1 py-2" rows={2} maxLength={300} aria-label={`${label} ${index + 1}`} value={line} onChange={(event) => onChange(lines.map((l, i) => (i === index ? event.target.value : l)))} />
        <button type="button" aria-label={`Remove ${label.toLowerCase()} ${index + 1}`} className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent" onClick={() => onChange(lines.filter((_, i) => i !== index))}>
          <Icon name="close" className="size-4" />
        </button>
      </div>
    ))}
    <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => onChange([...lines, ''])}>
      <Icon name="plus" className="size-4" />
      {`Add ${label.toLowerCase()}`}
    </button>
  </div>
);

const NoneSwitch = ({ none, onChange, what }: { none: boolean; onChange: (next: boolean) => void; what: string }) => (
  <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3">
    <span className="text-sm font-semibold">{`No ${what} this week`}</span>
    <Switch on={none} label={`No ${what} this week`} onChange={onChange} />
  </div>
);

// ---- text ------------------------------------------------------------------------------------------------------------

export function IntroEditor({ data, onSave, onBack }: EditorProps) {
  const [text, setText] = useState(String(data?.['text'] ?? ''));
  const { saving, problem, run } = useSection(onSave);
  return (
    <Shell number="1.1" title="Introduction" problem={problem} saving={saving} onBack={onBack} onSubmit={() => void run(() => ({ text: text.trim() }))}>
      <p className="text-sm text-muted-foreground">The standard introduction is added for you. Add a paragraph only if this week needs one.</p>
      <Field label="Extra paragraph (optional)">
        <textarea className="pcpc-input h-auto py-2" rows={5} maxLength={1000} value={text} onChange={(event) => setText(event.target.value)} />
      </Field>
    </Shell>
  );
}

export function EmergencyEditor({ data, onSave, onBack }: EditorProps) {
  const [unchanged, setUnchanged] = useState(data?.['unchanged'] !== false);
  const [update, setUpdate] = useState(String(data?.['update'] ?? ''));
  const { saving, problem, run } = useSection(onSave);
  return (
    <Shell number="6.4" title="Emergency preparedness and response plan" problem={problem} saving={saving} onBack={onBack} onSubmit={() => void run(() => (!unchanged && update.trim().length < 3 ? 'Say what has changed in the plan.' : { unchanged, update: unchanged ? '' : update.trim() }))}>
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3">
        <span className="text-sm font-semibold">The plan is unchanged from last week</span>
        <Switch on={unchanged} label="The plan is unchanged from last week" onChange={setUnchanged} />
      </div>
      {!unchanged && (
        <Field label="What has changed" required>
          <textarea className="pcpc-input h-auto py-2" rows={4} maxLength={2000} value={update} onChange={(event) => setUpdate(event.target.value)} />
        </Field>
      )}
    </Shell>
  );
}

// ---- bullets ---------------------------------------------------------------------------------------------------------

export function BulletsEditor({ number, title, what, data, onSave, onBack }: EditorProps & { number: string; title: string; what: string }) {
  const [none, setNone] = useState(data?.['none'] === true);
  const [lines, setLines] = useState<string[]>(() => { const l = asArray<string>(data?.['bullets']); return l.length ? l : ['']; });
  const { saving, problem, run } = useSection(onSave);
  return (
    <Shell number={number} title={title} problem={problem} saving={saving} onBack={onBack} onSubmit={() => void run(() => { const clean = cleanLines(lines); return none ? { none: true, bullets: [] } : clean.length === 0 ? `Add at least one line, or switch on "No ${what} this week".` : { none: false, bullets: clean }; })}>
      <NoneSwitch none={none} onChange={setNone} what={what} />
      {!none && <Lines lines={lines} onChange={setLines} label="Line" />}
    </Shell>
  );
}

export function SummaryEditor({ data, onSave, onBack }: EditorProps) {
  const [lines, setLines] = useState<string[]>(() => { const l = asArray<string>(data?.['bullets']); return l.length ? l : ['']; });
  const [percent, setPercent] = useState(typeof data?.['overallPercent'] === 'number' ? String(data['overallPercent']) : '');
  const { saving, problem, run } = useSection(onSave);
  return (
    <Shell number="1.3" title="Work progress summary" problem={problem} saving={saving} onBack={onBack} onSubmit={() => void run(() => {
      const clean = cleanLines(lines);
      const value = Number(percent);
      if (clean.length === 0) return 'Add at least one line about the work this week.';
      if (percent.trim() === '' || !Number.isFinite(value) || value < 0 || value > 100) return 'Enter the overall progress as a number from 0 to 100.';
      return { bullets: clean, overallPercent: value };
    })}>
      <Lines lines={lines} onChange={setLines} label="Line" />
      <Field label="Overall physical progress, %" required hint="Your own figure for the whole project. The project manager checks it on site.">
        <input className="pcpc-input w-28" inputMode="decimal" value={percent} onChange={(event) => setPercent(event.target.value)} />
      </Field>
    </Shell>
  );
}

// ---- targets ---------------------------------------------------------------------------------------------------------

/** Next week's target for each activity. Last week's target, this week's progress and the gap are worked out by the server and only shown. */
export function TargetsEditor({ data, lines, onSave, onBack }: EditorProps & { lines: TargetLine[] }) {
  const saved = new Map(asArray<{ id: string; nextTarget: number }>(data?.['items']).map((t) => [t.id, String(t.nextTarget)]));
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.id, saved.get(l.id) ?? (l.nextTarget === null ? '' : String(l.nextTarget))])));
  const { saving, problem, run } = useSection(onSave);
  return (
    <Shell number="1.4" title="Targets and deviation" problem={problem} saving={saving} onBack={onBack} onSubmit={() => void run(() => {
      const items = [];
      for (const line of lines) {
        const text = (values[line.id] ?? '').trim();
        if (text === '') continue;
        const n = Number(text);
        if (!Number.isFinite(n) || n < 0 || n > 100) return `The target for ${line.name} must be a number from 0 to 100.`;
        items.push({ id: line.id, nextTarget: n });
      }
      return items.length === 0 ? 'Enter a target for at least one activity.' : { items };
    })}>
      {lines.length === 0 && <p className="text-sm text-muted-foreground">Add the week&apos;s activities first (Physical progress). Then set a target for each.</p>}
      {lines.map((line) => (
        <div key={line.id} className="rounded-lg border border-border p-3">
          <p className="text-sm font-semibold">{line.name}</p>
          <p className="mb-2 text-xs text-muted-foreground">
            {line.previousTarget === null ? 'No target was set last week.' : `Target last week ${line.previousTarget}%.`}
            {` Done ${line.percent === null ? 'not entered yet' : `${line.percent}%`}.`}
            {line.deviation !== null && ` Deviation ${line.deviation > 0 ? '+' : ''}${line.deviation}%.`}
          </p>
          <Field label={`Target for next week, % (${line.name})`}>
            <input className="pcpc-input w-28" inputMode="decimal" value={values[line.id] ?? ''} onChange={(event) => setValues({ ...values, [line.id]: event.target.value })} />
          </Field>
        </div>
      ))}
    </Shell>
  );
}

// ---- activities ------------------------------------------------------------------------------------------------------

interface ActivityRow { id: string; name: string; percent: string; previousPercent: number | null; status: string }

export function ActivitiesEditor({ data, onSave, onBack }: EditorProps) {
  const [rows, setRows] = useState<ActivityRow[]>(() => asArray<{ id: string; name: string; percent: number | null; previousPercent: number | null; status: string }>(data?.['items']).map((a) => ({ ...a, percent: a.percent === null ? '' : String(a.percent) })));
  const { saving, problem, run } = useSection(onSave);
  const set = (index: number, changes: Partial<ActivityRow>) => setRows((current) => current.map((r, i) => (i === index ? { ...r, ...changes } : r)));
  return (
    <Shell number="1.2" title="Physical progress" problem={problem} saving={saving} onBack={onBack} onSubmit={() => void run(() => {
      if (rows.length === 0) return 'Add at least one activity.';
      const items = [];
      for (const row of rows) {
        const percent = Number(row.percent);
        if (!row.name.trim()) return 'Every activity needs a name.';
        if (row.percent.trim() === '' || !Number.isFinite(percent) || percent < 0 || percent > 100) return `Enter how much of "${row.name.trim()}" is done, from 0 to 100. Use 0 if it has not started.`;
        items.push({ id: row.id, name: row.name.trim(), percent, previousPercent: row.previousPercent, status: row.status.trim() });
      }
      return { items };
    })}>
      <p className="text-sm text-muted-foreground">Last week&apos;s figures are shown. Change what moved. An activity at 100% leaves next week&apos;s list.</p>
      {rows.map((row, index) => (
        <div key={row.id} className="pcpc-card space-y-3 bg-card p-3">
          <div className="flex items-start gap-2">
            <input className="pcpc-input flex-1 font-semibold" aria-label={`Activity ${index + 1} name`} placeholder="For example: Foundation and slab" value={row.name} onChange={(event) => set(index, { name: event.target.value })} />
            <button type="button" aria-label={`Remove activity ${index + 1}`} className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent" onClick={() => setRows(rows.filter((_, i) => i !== index))}>
              <Icon name="close" className="size-4" />
            </button>
          </div>
          <div className="flex items-end gap-2">
            <div className="w-24">
              <label className="pcpc-eyebrow mb-1 block" htmlFor={`pct-${row.id}`}>Done, %</label>
              <input id={`pct-${row.id}`} className="pcpc-input" inputMode="decimal" value={row.percent} onChange={(event) => set(index, { percent: event.target.value })} />
            </div>
            <p className="pb-3 text-xs text-muted-foreground">{row.previousPercent === null ? 'New this week' : `Last week ${row.previousPercent}%`}</p>
          </div>
          <div>
            <label className="pcpc-eyebrow mb-1 block" htmlFor={`st-${row.id}`}>This week</label>
            <input id={`st-${row.id}`} className="pcpc-input" maxLength={500} value={row.status} onChange={(event) => set(index, { status: event.target.value })} />
          </div>
        </div>
      ))}
      <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => setRows([...rows, { id: crypto.randomUUID(), name: '', percent: '', previousPercent: null, status: '' }])}>
        <Icon name="plus" className="size-4" />
        Add an activity
      </button>
    </Shell>
  );
}

// ---- rows ------------------------------------------------------------------------------------------------------------

interface FieldSpec { name: string; label: string; type: 'text' | 'number' | 'date' | 'select' | 'long'; required?: boolean; options?: (props: EditorProps) => { value: string; label: string }[]; hint?: string }
interface RowsSpec { number: string; title: string; what: string | null; fields: FieldSpec[]; empty: Record<string, string>; add: string }

const dateOptions = (props: EditorProps) => props.days.map((d) => ({ value: d, label: dayLong(d) }));
export const ROWS: Record<string, RowsSpec> = {
  materials: { number: '2.1', title: 'Materials brought to site', what: 'deliveries', add: 'Add a delivery', empty: { material: '', unit: '', quantity: '', note: '' }, fields: [
    { name: 'material', label: 'Material', type: 'text', required: true }, { name: 'unit', label: 'Unit', type: 'text', required: true, hint: 'For example bags, tonnes, m3' }, { name: 'quantity', label: 'Quantity', type: 'number', required: true }, { name: 'note', label: 'Note', type: 'text' } ] },
  instructions: { number: '3.1', title: 'Site instructions', what: null, add: 'Add an instruction', empty: { date: '', text: '' }, fields: [
    { name: 'date', label: 'Date', type: 'select', required: true, options: dateOptions }, { name: 'text', label: 'Instruction given on site', type: 'long', required: true } ] },
  meetings: { number: '3.4', title: 'Site meetings', what: 'meetings', add: 'Add a meeting', empty: { date: '', subject: '', notes: '' }, fields: [
    { name: 'date', label: 'Date', type: 'select', required: true, options: dateOptions }, { name: 'subject', label: 'Meeting', type: 'text', required: true }, { name: 'notes', label: 'Decisions and actions', type: 'long', required: true } ] },
  rfis: { number: '3.5', title: 'Requests for information', what: 'requests for information', add: 'Add a request', empty: { date: '', subject: '', responded: '' }, fields: [
    { name: 'date', label: 'Date asked', type: 'select', required: true, options: dateOptions }, { name: 'subject', label: 'What was asked', type: 'long', required: true }, { name: 'responded', label: 'Date answered', type: 'date', hint: 'Leave empty while it is waiting for an answer.' } ] },
  variations: { number: '3.6', title: 'Variations', what: 'variations', add: 'Add a variation', empty: { reference: '', description: '', effect: '' }, fields: [
    { name: 'reference', label: 'Reference', type: 'text' }, { name: 'description', label: 'Variation', type: 'long', required: true }, { name: 'effect', label: 'Effect on cost or time', type: 'text' } ] },
  equipment: { number: '4.2', title: 'Equipment on site', what: 'equipment', add: 'Add an item', empty: { name: '', number: '', work: '', hours: '' }, fields: [
    { name: 'name', label: 'Equipment', type: 'text', required: true }, { name: 'number', label: 'How many', type: 'number', required: true }, { name: 'work', label: 'Work done', type: 'text' }, { name: 'hours', label: 'Hours worked this week', type: 'number', required: true } ] },
  visitors: { number: '3.2', title: 'Visitors on site', what: 'visitors', add: 'Add a visitor', empty: { date: '', name: '', role: '', organisation: '' }, fields: [
    { name: 'date', label: 'Date', type: 'select', required: true, options: dateOptions }, { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'role', label: 'Role', type: 'text' }, { name: 'organisation', label: 'Organisation', type: 'text' } ] },
  ehsTraining: { number: '6.1', title: 'EHS training', what: 'training', add: 'Add a training session', empty: { date: '', topic: '', trained: '' }, fields: [
    { name: 'date', label: 'Date', type: 'select', required: true, options: dateOptions }, { name: 'topic', label: 'Topic', type: 'text', required: true }, { name: 'trained', label: 'People trained', type: 'number', required: true } ] },
  hazards: { number: '6.2', title: 'Hazard identification and observation', what: 'hazards', add: 'Add a hazard', empty: { hazard: '', control: '', status: 'open' }, fields: [
    { name: 'hazard', label: 'Hazard', type: 'long', required: true }, { name: 'control', label: 'Control measure', type: 'long', required: true }, { name: 'status', label: 'Status', type: 'select', required: true, options: () => [{ value: 'open', label: 'Open' }, { value: 'controlled', label: 'Controlled' }] } ] },
  incidents: { number: '6.5', title: 'Health and safety incidents', what: 'incidents', add: 'Add an incident', empty: { date: '', category: '', what: '', action: '' }, fields: [
    { name: 'date', label: 'Date', type: 'select', required: true, options: dateOptions }, { name: 'category', label: 'What kind', type: 'select', required: true, options: (p) => p.choices.incidentCategories.map((c) => ({ value: c, label: INCIDENT_LABEL[c] ?? c })) }, { name: 'what', label: 'What happened', type: 'long', required: true }, { name: 'action', label: 'Action taken', type: 'long' } ] },
};

export function RowsEditor({ kind, ...props }: EditorProps & { kind: keyof typeof ROWS }) {
  const spec = ROWS[kind]!;
  const [none, setNone] = useState(props.data?.['none'] === true);
  const [rows, setRows] = useState<Record<string, string>[]>(() => asArray<Record<string, unknown>>(props.data?.['items']).map((r) => Object.fromEntries(Object.keys(spec.empty).map((k) => [k, r[k] === undefined ? '' : String(r[k])]))));
  const { saving, problem, run } = useSection(props.onSave);
  const set = (index: number, name: string, value: string) => setRows((current) => current.map((r, i) => (i === index ? { ...r, [name]: value } : r)));
  return (
    <Shell number={spec.number} title={spec.title} problem={problem} saving={saving} onBack={props.onBack} onSubmit={() => void run(() => {
      if (spec.what && none) return { none: true, items: [] };
      if (rows.length === 0) return spec.what ? `Add an entry, or switch on "No ${spec.what} this week".` : { items: [] };
      const items = [];
      for (const row of rows) {
        const item: Record<string, unknown> = {};
        for (const field of spec.fields) {
          const value = (row[field.name] ?? '').trim();
          if (field.required && value === '') return `Fill in "${field.label}" on every row.`;
          if (field.type === 'number') {
            const n = Number(value);
            if (value !== '' && (!Number.isFinite(n) || n < 0)) return `"${field.label}" must be a number.`;
            item[field.name] = value === '' ? undefined : n;
          } else item[field.name] = value;
        }
        items.push(item);
      }
      return spec.what ? { none: false, items } : { items };
    })}>
      {spec.what && <NoneSwitch none={none} onChange={setNone} what={spec.what} />}
      {!(spec.what && none) && (
        <>
          {rows.map((row, index) => (
            <div key={index} className="pcpc-card space-y-3 bg-card p-3">
              <div className="flex items-center justify-between"><span className="pcpc-eyebrow">{`Entry ${index + 1}`}</span>
                <button type="button" aria-label={`Remove entry ${index + 1}`} className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent" onClick={() => setRows(rows.filter((_, i) => i !== index))}><Icon name="close" className="size-4" /></button></div>
              {spec.fields.map((field) => (
                <Field key={field.name} label={field.label} {...(field.required ? { required: true } : {})} {...(field.hint ? { hint: field.hint } : {})}>
                  {field.type === 'select' ? (
                    <select className="pcpc-input" value={row[field.name] ?? ''} onChange={(event) => set(index, field.name, event.target.value)}>
                      <option value="">Choose</option>
                      {field.options?.(props).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  ) : field.type === 'long' ? (
                    <textarea className="pcpc-input h-auto py-2" rows={3} maxLength={1000} value={row[field.name] ?? ''} onChange={(event) => set(index, field.name, event.target.value)} />
                  ) : (
                    <input className="pcpc-input" inputMode={field.type === 'number' ? 'decimal' : undefined} value={row[field.name] ?? ''} onChange={(event) => set(index, field.name, event.target.value)} />
                  )}
                </Field>
              ))}
            </div>
          ))}
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => setRows([...rows, { ...spec.empty, ...(spec.empty['date'] === '' && props.day ? { date: props.day } : {}) }])}>
            <Icon name="plus" className="size-4" />
            {spec.add}
          </button>
        </>
      )}
    </Shell>
  );
}

// ---- day pills -------------------------------------------------------------------------------------------------------

const DayPills = ({ days, day, onDay, marked }: { days: string[]; day: string; onDay: (d: string) => void; marked: Set<string> }) => (
  <div role="tablist" aria-label="Day" className="flex flex-wrap gap-2">
    {days.map((d) => (
      <button key={d} type="button" role="tab" aria-selected={d === day} onClick={() => onDay(d)} className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${d === day ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'}`}>
        {dayShort(d)}
        {marked.has(d) && <span className="sr-only"> (entered)</span>}
        {marked.has(d) && d !== day && <span aria-hidden="true" className="ml-1 text-success">{'•'}</span>}
      </button>
    ))}
  </div>
);

// ---- labour ----------------------------------------------------------------------------------------------------------

interface DayForm { counts: Record<string, string>; men: string; women: string; pwd: string; plant: string }
const blankDay = (trades: string[]): DayForm => ({ counts: Object.fromEntries(trades.map((t) => [t, ''])), men: '', women: '', pwd: '', plant: '' });
const toDayForm = (trades: string[], d: LabourDay): DayForm => ({ counts: Object.fromEntries(trades.map((t) => [t, d.counts[t] ? String(d.counts[t]) : ''])), men: d.men ? String(d.men) : '', women: d.women ? String(d.women) : '', pwd: d.pwd ? String(d.pwd) : '', plant: d.plant ? String(d.plant) : '' });
const fromDayForm = (f: DayForm): LabourDay => ({ counts: Object.fromEntries(Object.entries(f.counts).map(([t, n]) => [t, toCount(n)])), men: toCount(f.men), women: toCount(f.women), pwd: toCount(f.pwd), plant: toCount(f.plant) });

export function LabourEditor({ data, days, day, onDay, onSave, onBack }: EditorProps) {
  const [trades, setTrades] = useState<string[]>(() => asArray<string>(data?.['trades']));
  const [forms, setForms] = useState<Record<string, DayForm>>(() => {
    const saved = (data?.['days'] ?? {}) as Record<string, LabourDay>;
    const t = asArray<string>(data?.['trades']);
    return Object.fromEntries(Object.entries(saved).map(([d, v]) => [d, toDayForm(t, v)]));
  });
  const [newTrade, setNewTrade] = useState('');
  const { saving, problem, run } = useSection(onSave);
  const form = forms[day] ?? blankDay(trades);
  const setForm = (next: DayForm) => setForms((current) => ({ ...current, [day]: next }));
  const live = fromDayForm(form);
  const mismatch = isEmptyDay(live) ? null : labourProblem(live);
  const entered = new Set(Object.entries(forms).filter(([, f]) => !isEmptyDay(fromDayForm(f))).map(([d]) => d));
  const previous = days[days.indexOf(day) - 1];

  const addTrade = () => {
    const name = newTrade.trim();
    if (!name || trades.includes(name)) return;
    setTrades([...trades, name]);
    setForms((current) => Object.fromEntries(Object.entries(current).map(([d, f]) => [d, { ...f, counts: { ...f.counts, [name]: '' } }])));
    setNewTrade('');
  };
  const removeTrade = (name: string) => {
    setTrades(trades.filter((t) => t !== name));
    setForms((current) => Object.fromEntries(Object.entries(current).map(([d, f]) => [d, { ...f, counts: Object.fromEntries(Object.entries(f.counts).filter(([t]) => t !== name)) }])));
  };

  return (
    <Shell number="4.1" title="Labour record" problem={problem} saving={saving} onBack={onBack} onSubmit={() => void run(() => {
      const result: Record<string, LabourDay> = {};
      for (const [d, f] of Object.entries(forms)) {
        const value = fromDayForm(f);
        if (isEmptyDay(value)) continue;
        const wrong = labourProblem(value);
        if (wrong) return `${dayLong(d)}: ${wrong}`;
        result[d] = value;
      }
      if (Object.keys(result).length === 0) return 'Enter the labour for at least one day.';
      return { trades, days: result };
    })}>
      <DayPills days={days} day={day} onDay={onDay} marked={entered} />
      <div className="pcpc-card space-y-3 bg-card p-3">
        <h3 className="text-sm font-bold">{dayLong(day)}</h3>
        {trades.length === 0 && <p className="text-sm text-muted-foreground">Add the trades working on site, for example masons or carpenters. They are kept for next week.</p>}
        {trades.map((trade) => (
          <div key={trade} className="flex items-center gap-2">
            <label className="min-w-0 flex-1 truncate text-sm font-semibold" htmlFor={`trade-${trade}`}>{trade}</label>
            <input id={`trade-${trade}`} className="pcpc-input w-20 text-center" inputMode="numeric" value={form.counts[trade] ?? ''} onChange={(event) => setForm({ ...form, counts: { ...form.counts, [trade]: event.target.value } })} />
            <button type="button" aria-label={`Remove ${trade}`} className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent" onClick={() => removeTrade(trade)}><Icon name="close" className="size-4" /></button>
          </div>
        ))}
        <div className="flex gap-2">
          <input className="pcpc-input flex-1" aria-label="New trade" placeholder="Add a trade" maxLength={80} value={newTrade} onChange={(event) => setNewTrade(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addTrade(); } }} />
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={addTrade}>Add</button>
        </div>
        <p className="text-sm font-semibold">{`Total on site: ${tradesTotal(live)}`}</p>
      </div>
      <div className="pcpc-card bg-card p-3">
        <h3 className="mb-2 text-sm font-bold">Who worked</h3>
        <div className="grid grid-cols-3 gap-2">
          {([['men', 'Men'], ['women', 'Women'], ['pwd', 'PWD']] as const).map(([k, label]) => (
            <div key={k}><label className="pcpc-eyebrow mb-1 block" htmlFor={`lab-${k}`}>{label}</label><input id={`lab-${k}`} className="pcpc-input text-center" inputMode="numeric" value={form[k]} onChange={(event) => setForm({ ...form, [k]: event.target.value })} /></div>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">PWD means people with disabilities. They are counted inside men and women, so men plus women equals the total on site.</p>
        {mismatch && <p role="alert" className="mt-2 text-sm font-semibold text-danger">{mismatch}</p>}
        <div className="mt-3 w-32"><label className="pcpc-eyebrow mb-1 block" htmlFor="lab-plant">Plant on site</label><input id="lab-plant" className="pcpc-input text-center" inputMode="numeric" value={form.plant} onChange={(event) => setForm({ ...form, plant: event.target.value })} /></div>
      </div>
      {previous && forms[previous] && isEmptyDay(live) && (
        <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => setForm({ ...forms[previous]!, counts: { ...forms[previous]!.counts } })}>{`Copy ${dayShort(previous)} to ${dayShort(day)}`}</button>
      )}
    </Shell>
  );
}

// ---- weather ---------------------------------------------------------------------------------------------------------

interface WeatherDay { morning: string; afternoon: string; hoursLost: string; note: string }

export function WeatherEditor({ data, days, day, onDay, choices, onSave, onBack }: EditorProps) {
  const [forms, setForms] = useState<Record<string, WeatherDay>>(() => Object.fromEntries(Object.entries((data?.['days'] ?? {}) as Record<string, { morning: string; afternoon: string; hoursLost: number; note: string }>).map(([d, v]) => [d, { morning: v.morning, afternoon: v.afternoon, hoursLost: v.hoursLost ? String(v.hoursLost) : '', note: v.note }])));
  const { saving, problem, run } = useSection(onSave);
  const form = forms[day] ?? { morning: '', afternoon: '', hoursLost: '', note: '' };
  const setForm = (next: WeatherDay) => setForms((current) => ({ ...current, [day]: next }));
  const entered = new Set(Object.entries(forms).filter(([, f]) => f.morning && f.afternoon).map(([d]) => d));
  const chips = (field: 'morning' | 'afternoon', label: string) => (
    <fieldset className="space-y-1">
      <legend className="pcpc-eyebrow">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {choices.weather.map((c) => (
          <button key={c} type="button" aria-pressed={form[field] === c} onClick={() => setForm({ ...form, [field]: c })} className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${form[field] === c ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'}`}>{WEATHER_LABEL[c] ?? c}</button>
        ))}
      </div>
    </fieldset>
  );
  return (
    <Shell number="5" title="Weather report" problem={problem} saving={saving} onBack={onBack} onSubmit={() => void run(() => {
      const result: Record<string, { morning: string; afternoon: string; hoursLost: number; note: string }> = {};
      for (const [d, f] of Object.entries(forms)) {
        if (!f.morning && !f.afternoon) continue;
        if (!f.morning || !f.afternoon) return `${dayLong(d)}: choose the weather for the morning and the afternoon.`;
        const hours = f.hoursLost.trim() === '' ? 0 : Number(f.hoursLost);
        if (!Number.isFinite(hours) || hours < 0 || hours > 24) return `${dayLong(d)}: hours lost must be from 0 to 24.`;
        result[d] = { morning: f.morning, afternoon: f.afternoon, hoursLost: hours, note: f.note.trim() };
      }
      return Object.keys(result).length === 0 ? 'Enter the weather for at least one day.' : { days: result };
    })}>
      <DayPills days={days} day={day} onDay={onDay} marked={entered} />
      <div className="pcpc-card space-y-4 bg-card p-3">
        <h3 className="text-sm font-bold">{dayLong(day)}</h3>
        {chips('morning', 'Morning')}
        {chips('afternoon', 'Afternoon')}
        <div className="w-40"><label className="pcpc-eyebrow mb-1 block" htmlFor="wx-hours">Hours lost to weather</label><input id="wx-hours" className="pcpc-input" inputMode="decimal" value={form.hoursLost} onChange={(event) => setForm({ ...form, hoursLost: event.target.value })} /></div>
        <div><label className="pcpc-eyebrow mb-1 block" htmlFor="wx-note">Note (optional)</label><input id="wx-note" className="pcpc-input" maxLength={200} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} /></div>
      </div>
      <p className="text-xs text-muted-foreground">{`The report needs all ${days.length} days before it can be sent. ${entered.size} entered so far.`}</p>
    </Shell>
  );
}

// ---- protective equipment --------------------------------------------------------------------------------------------

interface PpeRow { item: string; state: string; note: string }

export function PpeEditor({ data, choices, onSave, onBack }: EditorProps) {
  const [rows, setRows] = useState<PpeRow[]>(() => asArray<PpeRow>(data?.['items']).map((r) => ({ item: r.item, state: r.state, note: r.note ?? '' })));
  const { saving, problem, run } = useSection(onSave);
  const set = (index: number, changes: Partial<PpeRow>) => setRows((current) => current.map((r, i) => (i === index ? { ...r, ...changes } : r)));
  return (
    <Shell number="6.3" title="Personal protective equipment" problem={problem} saving={saving} onBack={onBack} onSubmit={() => void run(() => (rows.length === 0 || rows.some((r) => !r.item.trim()) ? 'Add the equipment checked, and name every row.' : { items: rows.map((r) => ({ item: r.item.trim(), state: r.state, note: r.note.trim() })) }))}>
      <p className="text-sm text-muted-foreground">Last week&apos;s list. Change what is different on site this week, then save.</p>
      {rows.map((row, index) => (
        <div key={index} className="pcpc-card space-y-2 bg-card p-3">
          <div className="flex items-center gap-2">
            <input className="pcpc-input flex-1 font-semibold" aria-label={`Equipment ${index + 1}`} value={row.item} onChange={(event) => set(index, { item: event.target.value })} />
            <button type="button" aria-label={`Remove ${row.item || `equipment ${index + 1}`}`} className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent" onClick={() => setRows(rows.filter((_, i) => i !== index))}><Icon name="close" className="size-4" /></button>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label={`${row.item} state`}>
            {choices.ppeStates.map((s) => (
              <button key={s} type="button" aria-pressed={row.state === s} onClick={() => set(index, { state: s })} className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${row.state === s ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'}`}>{PPE_LABEL[s] ?? s}</button>
            ))}
          </div>
          <input className="pcpc-input" aria-label={`Note on ${row.item}`} placeholder="Note (optional)" maxLength={200} value={row.note} onChange={(event) => set(index, { note: event.target.value })} />
        </div>
      ))}
      <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => setRows([...rows, { item: '', state: 'compliant', note: '' }])}><Icon name="plus" className="size-4" />Add equipment</button>
    </Shell>
  );
}
