import { describe, expect, it } from 'vitest';
import { carryOver } from '../../src/features/progress/report-carry.js';
import { documentNumber, incidentTotals, labourTotals, weekNumber } from '../../src/features/progress/report-derive.js';
import { checkSection, completeness, missingRequired, readContent, SECTIONS, workingDays, type ReportContent } from '../../src/features/progress/report-template.js';

const ctx = { periodStart: '2026-11-16', periodEnd: '2026-11-21' };
const labour = (men: number, women: number, counts: Record<string, number>, pwd = 0) => ({ trades: Object.keys(counts), days: { '2026-11-19': { counts, men, women, pwd, plant: 2 } } });

describe('week and document numbers', () => {
  it('counts weeks from the week holding the planned start', () => {
    expect(weekNumber('2026-11-04', '2026-11-02')).toBe(1);
    expect(weekNumber('2026-11-04', '2026-11-09')).toBe(2);
    expect(weekNumber('2026-11-04', '2026-11-16')).toBe(3);
    expect(weekNumber('2026-11-04', '2026-10-01')).toBe(1);
    expect(weekNumber(null, '2026-11-16')).toBeNull();
  });
  it('builds RPT + week + period end', () => {
    expect(documentNumber(3, '2026-11-21')).toBe('RPT03.21.11.2026');
    expect(documentNumber(12, '2027-01-02')).toBe('RPT12.02.01.2027');
  });
});

describe('working days', () => {
  it('lists Monday to Saturday and leaves Sunday out', () => {
    expect(workingDays('2026-11-16', '2026-11-22')).toHaveLength(6);
    expect(workingDays('2026-11-16', '2026-11-22')).not.toContain('2026-11-22');
  });
});

describe('checking a section', () => {
  it('accepts labour where men plus women equals the trades total', () => {
    expect(checkSection('labour', labour(10, 2, { Masons: 8, Labourers: 4 }), ctx).ok).toBe(true);
  });
  it('refuses labour that does not add up, a day outside the period, and more PWD than workers', () => {
    expect(checkSection('labour', labour(10, 3, { Masons: 8, Labourers: 4 }), ctx)).toMatchObject({ ok: false });
    expect(checkSection('labour', { trades: ['Masons'], days: { '2026-12-01': { counts: { Masons: 1 }, men: 1, women: 0, pwd: 0, plant: 0 } } }, ctx)).toMatchObject({ ok: false });
    expect(checkSection('labour', labour(1, 0, { Masons: 1 }, 2), ctx)).toMatchObject({ ok: false });
  });
  it('refuses "none" together with entries, and unknown incident categories', () => {
    expect(checkSection('visitors', { none: true, items: [{ date: '2026-11-17', name: 'A', role: '', organisation: '' }] }, ctx)).toMatchObject({ ok: false });
    expect(checkSection('incidents', { none: false, items: [{ date: '2026-11-17', category: 'explosion', what: 'x' }] }, ctx)).toMatchObject({ ok: false });
    expect(checkSection('incidents', { none: false, items: [{ date: '2026-11-17', category: 'near_miss', what: 'Brick fell from scaffold', action: 'Area cordoned' }] }, ctx).ok).toBe(true);
  });
  it('refuses a visitor dated outside the period and unknown keys', () => {
    expect(checkSection('visitors', { none: false, items: [{ date: '2026-11-30', name: 'A' }] }, ctx)).toMatchObject({ ok: false });
    expect(checkSection('matters', { none: false, bullets: ['x'], extra: 1 }, ctx)).toMatchObject({ ok: false });
  });
});

describe('completeness', () => {
  const none: ReportContent = { sections: {}, saved: [] };
  it('starts with every section not started and photographs counted from outside', () => {
    const status = completeness(none, ctx, 0);
    expect(SECTIONS.every((s) => status[s.key] === 'not_started')).toBe(true);
    expect(completeness(none, ctx, 2).photos).toBe('complete');
  });
  it('marks a saved but unfinished section in progress and a finished one complete', () => {
    const content: ReportContent = { sections: { summary: { bullets: ['Slab cast'], overallPercent: null }, matters: { none: true, bullets: [] } }, saved: ['summary', 'matters'] };
    const status = completeness(content, ctx, 0);
    expect(status.summary).toBe('in_progress');
    expect(status.matters).toBe('complete');
  });
  it('needs every working day of weather', () => {
    const entry = { morning: 'sunny', afternoon: 'cloudy', hoursLost: 0, note: '' };
    const days = Object.fromEntries(workingDays(ctx.periodStart, ctx.periodEnd).map((d) => [d, entry]));
    const partial = { sections: { weather: { days: { '2026-11-16': entry } } }, saved: ['weather' as const] };
    expect(completeness(partial, ctx, 0).weather).toBe('in_progress');
    expect(completeness({ sections: { weather: { days } }, saved: ['weather'] }, ctx, 0).weather).toBe('complete');
  });
  it('lists the required sections still open, leaving optional ones out', () => {
    const open = missingRequired(completeness(none, ctx, 0)).map((s) => s.key);
    expect(open).toContain('summary');
    expect(open).not.toContain('intro');
    expect(open).not.toContain('instructions');
  });
});

describe('derived numbers', () => {
  it('totals labour and counts visitors', () => {
    const content: ReportContent = { sections: { labour: labour(10, 2, { Masons: 8, Labourers: 4 }, 1), visitors: { none: false, items: [{}, {}] } }, saved: [] };
    const totals = labourTotals(content);
    expect(totals.week).toEqual({ total: 12, men: 10, women: 2, pwd: 1 });
    expect(totals.visitorCount).toBe(2);
  });
  it('counts incidents this week and to date', () => {
    const row = (category: string) => ({ date: '2026-11-17', category, what: 'x', action: '' });
    const now: ReportContent = { sections: { incidents: { none: false, items: [row('near_miss')] } }, saved: [] };
    const before: ReportContent = { sections: { incidents: { none: false, items: [row('near_miss'), row('first_aid')] } }, saved: [] };
    const totals = incidentTotals(now, [before]);
    expect(totals.thisWeek.near_miss).toBe(1);
    expect(totals.toDate.near_miss).toBe(2);
    expect(totals.toDate.first_aid).toBe(1);
  });
});

describe('carry-over', () => {
  it('starts empty with standard protective equipment when there is no earlier report', () => {
    const fresh = carryOver(null);
    expect(fresh.saved).toEqual([]);
    expect((fresh.sections.ppe?.['items'] as unknown[]).length).toBe(6);
    expect(fresh.sections.activities).toBeUndefined();
  });
  it('carries activities (finished ones drop off), trades, hazards and equipment; clears everything typed weekly', () => {
    const previous = readContent({
      sections: {
        activities: { items: [{ id: 'a', name: 'Slab', percent: 70, previousPercent: 50, status: 'x' }, { id: 'b', name: 'Setting out', percent: 100, previousPercent: 90, status: '' }] },
        labour: labour(10, 2, { Masons: 8, Labourers: 4 }),
        hazards: { none: false, items: [{ hazard: 'Open trench', control: 'Barrier', status: 'open' }] },
        materials: { none: false, items: [{ material: 'Cement', unit: 'bags', quantity: 50 }] },
        summary: { bullets: ['x'], overallPercent: 40 },
      },
      saved: ['activities', 'labour', 'materials', 'summary'],
    });
    const next = carryOver(previous);
    expect(next.sections.activities?.['items']).toEqual([{ id: 'a', name: 'Slab', percent: null, previousPercent: 70, status: '' }]);
    expect(next.sections.labour).toEqual({ trades: ['Masons', 'Labourers'], days: {} });
    expect((next.sections.hazards?.['items'] as unknown[]).length).toBe(1);
    expect(next.sections.materials).toBeUndefined();
    expect(next.sections.summary).toBeUndefined();
    expect(next.saved).toEqual([]);
  });
});
