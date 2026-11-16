import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_FILTERS, applyFilters, byDay, eventDay, gridRange, itemHref, loadFilters, monthGrid, monthLabel, saveFilters, shiftMonth, startOfWorkingDay, timeline, toItems, wantsHistory, type CalendarItem, type ItemKind } from '@/lib/calendar';
import type { ApiCalendar, ApiCalendarProject } from '@/types/api';

describe('the month grid', () => {
  it('is six whole weeks, Monday first, with the days of the months either side filling the ends', () => {
    const grid = monthGrid({ year: 2026, month: 10 }); // November 2026 begins on a Sunday
    expect(grid).toHaveLength(42);
    expect(grid[0]).toMatchObject({ key: '2026-10-26', inMonth: false });
    expect(grid[6]).toMatchObject({ key: '2026-11-01', day: 1, inMonth: true, weekend: true });
    expect(grid[41]!.key).toBe('2026-12-06');
    expect(grid.filter((cell) => cell.inMonth)).toHaveLength(30);
  });

  it('starts on the first when the month begins on a Monday', () => {
    expect(monthGrid({ year: 2026, month: 5 })[0]).toMatchObject({ key: '2026-06-01', inMonth: true });
  });

  it('has a 29th of February in a leap year and not otherwise', () => {
    expect(monthGrid({ year: 2028, month: 1 }).some((cell) => cell.key === '2028-02-29' && cell.inMonth)).toBe(true);
    expect(monthGrid({ year: 2027, month: 1 }).some((cell) => cell.key === '2027-02-29')).toBe(false);
  });

  it('marks Saturdays and Sundays', () => {
    const weekend = monthGrid({ year: 2026, month: 10 }).filter((cell) => cell.weekend).map((cell) => cell.key);
    expect(weekend.slice(0, 4)).toEqual(['2026-10-31', '2026-11-01', '2026-11-07', '2026-11-08']);
  });

  it('asks the server for the whole grid, which is under its limit', () => {
    expect(gridRange(monthGrid({ year: 2026, month: 10 }))).toEqual({ from: '2026-10-26', to: '2026-12-06' });
  });

  it('moves between months across a year end, and names them', () => {
    expect(shiftMonth({ year: 2026, month: 11 }, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth({ year: 2026, month: 0 }, -1)).toEqual({ year: 2025, month: 11 });
    expect(monthLabel({ year: 2026, month: 10 })).toBe('November 2026');
  });
});

const project = (over: Partial<ApiCalendarProject> = {}): ApiCalendarProject => ({ id: 'p1', reference: 'PRJ-0001', name: 'Karen Villas', start: '2026-01-12', plannedEnd: '2026-12-18', revisedEnd: '2026-12-18', extensionDays: 0, ...over });
const data = (over: Partial<ApiCalendar> = {}): ApiCalendar => ({ from: '2026-10-26', to: '2026-12-06', projects: [project()], events: [], ...over });

describe('what falls on a day', () => {
  it('puts an inspection on the viewer’s own day and a deadline on its date', () => {
    const local = new Date(2026, 10, 17, 9, 30).toISOString();
    expect(eventDay({ kind: 'inspection', date: local })).toBe('2026-11-17');
    expect(eventDay({ kind: 'instruction_due', date: '2026-11-20' })).toBe('2026-11-20');
  });

  it('adds the start and the end of each project, and the extension to the end', () => {
    const items = toItems(data({ projects: [project({ revisedEnd: '2026-12-28', extensionDays: 10 })] }));
    expect(items.map((item) => [item.kind, item.day])).toEqual([['project_start', '2026-01-12'], ['project_end', '2026-12-28']]);
    expect(items[1]!.detail).toBe('Planned end moved on by 10 days');
  });

  it('skips a start or an end the project does not have yet', () => {
    expect(toItems(data({ projects: [project({ start: null, plannedEnd: null, revisedEnd: null })] }))).toEqual([]);
  });

  it('names the project on each event, and gives an inspection its time', () => {
    const when = new Date(2026, 10, 17, 9, 30).toISOString();
    const [item] = toItems(data({ projects: [project({ start: null, plannedEnd: null, revisedEnd: null })], events: [{ kind: 'inspection', date: when, projectId: 'p1', entityId: 'v1', reference: 'SV-0001', title: 'Slab review', status: 'open', detail: 'Level 3', overdue: false }] }));
    expect(item).toMatchObject({ projectName: 'Karen Villas', time: '09:30', day: '2026-11-17', entityId: 'v1' });
  });

  it('orders a day: starts, then inspections by time, then deadlines, then ends', () => {
    const at = (hour: number) => new Date(2026, 10, 17, hour).toISOString();
    const event = (kind: 'inspection' | 'instruction_due', date: string, title: string) => ({ kind, date, projectId: 'p1', entityId: title, reference: 'R', title, status: 'open', detail: null, overdue: false });
    const items = toItems(data({ projects: [project({ start: '2026-11-17', plannedEnd: '2026-11-17', revisedEnd: '2026-11-17' })], events: [event('instruction_due', '2026-11-17', 'Due'), event('inspection', at(15), 'Later'), event('inspection', at(8), 'Early')] }));
    expect(byDay(items).get('2026-11-17')!.map((item) => item.title)).toEqual(['Karen Villas starts', 'Early', 'Later', 'Due', 'Karen Villas is due to end']);
  });
});

describe('where an item opens', () => {
  const base = { projectId: 'p1', entityId: 'x1' };
  it('opens an inspection on its page', () => expect(itemHref({ ...base, kind: 'inspection' }, false)).toBe('/projects/p1/sim/x1'));
  it('opens a deadline where this person works instructions', () => {
    expect(itemHref({ ...base, kind: 'instruction_due' }, true)).toBe('/projects/p1/progress/instructions?open=x1');
    expect(itemHref({ ...base, kind: 'instruction_due' }, false)).toBe('/projects/p1/instructions?open=x1');
  });
  it('opens a start or an end on the project', () => expect(itemHref({ ...base, kind: 'project_end' }, false)).toBe('/projects/p1'));
});

it('fills a new inspection with nine in the morning of the chosen day', () => {
  expect(startOfWorkingDay('2026-11-17')).toBe('2026-11-17T09:00');
});

describe('the project timelines', () => {
  const a = project({ id: 'a', start: '2026-01-01', plannedEnd: '2026-01-11', revisedEnd: '2026-01-11' });
  const b = project({ id: 'b', start: '2026-01-01', plannedEnd: '2026-01-21', revisedEnd: '2026-01-31', extensionDays: 10 });

  it('lays the bars on one axis from the earliest start to the latest end', () => {
    const result = timeline([a, b], '2026-01-16');
    expect([result.axisStart, result.axisEnd]).toEqual(['2026-01-01', '2026-01-31']);
    expect(result.rows[0]).toMatchObject({ left: 0 });
    expect(result.rows[0]!.width).toBeCloseTo(33.33, 1);
    expect(result.rows[1]!.width).toBeCloseTo(66.67, 1);
    expect(result.rows[1]!.extensionWidth).toBeCloseTo(33.33, 1);
    expect(result.today).toBeCloseTo(50, 1);
  });

  it('leaves today off when it is outside the axis', () => {
    expect(timeline([a], '2027-06-01').today).toBeNull();
  });

  it('keeps projects without both dates out of the bars but names them', () => {
    const result = timeline([a, project({ id: 'c', name: 'No dates', start: null, plannedEnd: null, revisedEnd: null })], '2026-01-05');
    expect(result.rows).toHaveLength(1);
    expect(result.undated.map((entry) => entry.name)).toEqual(['No dates']);
  });

  it('copes with nothing to draw, and with a project that starts and ends on one day', () => {
    expect(timeline([], '2026-01-05').rows).toEqual([]);
    const one = timeline([project({ start: '2026-03-01', plannedEnd: '2026-03-01', revisedEnd: '2026-03-01' })], '2026-03-01');
    expect(one.rows[0]!.width).toBeGreaterThan(0);
  });
});

describe('calendar filters', () => {
  const item = (kind: ItemKind, projectId: string): CalendarItem => ({ id: `${kind}:${projectId}`, kind, entityId: 'e', day: '2026-11-17', time: null, projectId, projectName: projectId, reference: 'R', title: 't', overdue: false, detail: null });
  const items = [item('inspection', 'p1'), item('instruction_due', 'p2'), item('inspection_done', 'p1')];

  it('hides history by default and shows it when switched on', () => {
    expect(applyFilters(items, DEFAULT_FILTERS).map((i) => i.kind)).toEqual(['inspection', 'instruction_due']);
    const on = { ...DEFAULT_FILTERS, kinds: { ...DEFAULT_FILTERS.kinds, inspection_done: true } };
    expect(applyFilters(items, on)).toHaveLength(3);
    expect(wantsHistory(on)).toBe(true);
    expect(wantsHistory(DEFAULT_FILTERS)).toBe(false);
  });

  it('keeps only the chosen projects', () => {
    expect(applyFilters(items, { ...DEFAULT_FILTERS, projectIds: ['p2'] }).map((i) => i.projectId)).toEqual(['p2']);
  });

  it('remembers the choice, and falls back to the default when storage is empty, broken or unavailable', () => {
    const store = new Map<string, string>();
    const fake = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    vi.stubGlobal('localStorage', fake);
    expect(loadFilters()).toEqual(DEFAULT_FILTERS);
    const chosen = { projectIds: ['p1'], kinds: { ...DEFAULT_FILTERS.kinds, inspection_done: true } };
    saveFilters(chosen);
    expect(loadFilters()).toEqual(chosen);
    store.set([...store.keys()][0]!, '{not json');
    expect(loadFilters()).toEqual(DEFAULT_FILTERS);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(loadFilters()).toEqual(DEFAULT_FILTERS);
    expect(() => saveFilters(chosen)).not.toThrow();
    vi.unstubAllGlobals();
  });
});
