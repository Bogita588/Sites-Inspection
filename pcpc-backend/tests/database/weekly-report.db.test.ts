import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { notifications } from '../../src/database/schema/notifications.js';
import { projects } from '../../src/database/schema/projects.js';
import { instructions, siteVisits } from '../../src/database/schema/site-operations.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage } from '../setup/fake-storage.js';
import { createWeeklyRequests, nairobiDay } from '../../src/features/progress/report-schedule.js';

vi.hoisted(() => {
  process.env['RATE_LIMIT_MAX'] = '100000';
});

let fx: Fixture;
const storage = createFakeStorage();
overrideStorage(storage);

const P = () => `/projects/${fx.projectId}`;
const R = (id?: string) => (id ? `${P()}/progress/reports/${id}` : `${P()}/progress/reports`);
const WEEK = (start: string, end: string) => ({ periodStart: start, periodEnd: end });

interface Report { id: string; version: number; status: string; weekNumber: number; documentNumber: string; content: { sections: Record<string, Record<string, unknown>>; saved: string[] }; completeness: Record<string, string>; derived: { photoCount: number; labour: { week: { men: number; women: number } }; incidents: { toDate: Record<string, number> } }; [key: string]: unknown }

const start = async (who = 'cow', week = WEEK('2026-11-16', '2026-11-21')): Promise<Report> => {
  const response = await fx.post(who, R(), { ...week, structured: true });
  expect(response.status, `${who} starts`).toBe(201);
  return (await fx.get(who, R(response.body.data.id))).body.data;
};
const save = (who: string, report: Report, key: string, data: object) => fx.patch(who, `${R(report.id)}/sections/${key}`, { expectedVersion: report.version, data });
const reload = async (who: string, report: Report): Promise<Report> => (await fx.get(who, R(report.id))).body.data;
async function savedOk(who: string, report: Report, key: string, data: object): Promise<Report> {
  const response = await save(who, report, key, data);
  expect(response.status, `${key}: ${JSON.stringify(response.body)}`).toBe(200);
  return reload(who, report);
}

async function photo(who: string, report: Report) {
  const registered = await fx.post(who, `${P()}/attachments`, { entityType: 'progress_report', entityId: report.id, filename: 'site.jpg', mimeType: 'image/jpeg', sizeBytes: 2000 });
  expect(registered.status).toBe(201);
  const id = registered.body.data.attachment.id as string;
  const [row] = await db.select({ key: attachments.storageKey }).from(attachments).where(eq(attachments.id, id));
  storage.simulateUpload(row!.key, 2000);
  expect((await fx.post(who, `${P()}/attachments/${id}/confirm`)).status).toBe(200);
}

// Each test uses its own week (the clerk of works may start one report per week), counted in Mondays from the first one.
const MONDAY0 = Date.UTC(2026, 10, 16);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekOf = (n: number) => WEEK(iso(MONDAY0 + n * 7 * 86_400_000), iso(MONDAY0 + (n * 7 + 5) * 86_400_000));
const dayOf = (n: number, offset: number) => iso(MONDAY0 + (n * 7 + offset) * 86_400_000);
const weatherFor = (n: number) => ({ days: Object.fromEntries([0, 1, 2, 3, 4, 5].map((o) => [dayOf(n, o), { morning: 'sunny', afternoon: 'cloudy', hoursLost: 0, note: '' }])) });
const labourFor = (n: number) => ({ trades: ['Masons', 'Labourers'], days: { [dayOf(n, 3)]: { counts: { Masons: 8, Labourers: 6 }, men: 11, women: 3, pwd: 1, plant: 2 } } });
const incidentsFor = (n: number) => ({ none: false, items: [{ date: dayOf(n, 2), category: 'near_miss', what: 'Brick fell from scaffold', action: 'Area cordoned' }] });
const SUMMARY = { bullets: ['Slab bay 3 cast'], overallPercent: 42 };
const MATTERS = { none: true, bullets: [] };
const everything = (n: number): Record<string, object> => ({
  activities: { items: [{ id: 'a1', name: 'Slab', percent: 40, previousPercent: null, status: 'Bay 3 cast' }] },
  summary: SUMMARY,
  materials: { none: false, items: [{ material: 'Cement', unit: 'bags', quantity: 120, note: '' }] },
  qualityChecks: MATTERS,
  qualityAssurance: MATTERS,
  visitors: { none: true, items: [] },
  matters: MATTERS,
  labour: labourFor(n),
  weather: weatherFor(n),
  ehsTraining: { none: true, items: [] },
  hazards: { none: true, items: [] },
  ppe: { items: [{ item: 'Safety helmets', state: 'compliant', note: '' }] },
  emergencyPlan: { unchanged: true, update: '' },
  incidents: incidentsFor(n),
});
async function fillAll(who: string, report: Report, n: number): Promise<Report> {
  let current = report;
  for (const [key, data] of Object.entries(everything(n))) current = await savedOk(who, current, key, data);
  return current;
}

describe('the clerk of works weekly report', () => {
  beforeAll(async () => {
    fx = await buildFixture();
    await db.update(projects).set({ plannedStartDate: '2026-11-04' }).where(eq(projects.id, fx.projectId));
  });

  it('starts a structured report with the week and document number worked out', async () => {
    const report = await start('cow', weekOf(0));
    expect(report.weekNumber).toBe(3);
    expect(report.documentNumber).toBe('RPT03.21.11.2026');
    expect(report.status).toBe('draft');
    expect(report.completeness['summary']).toBe('not_started');
  });

  it('serves the template to anyone who can see progress', async () => {
    const response = await fx.get('pm', `${P()}/report-template`);
    expect(response.status).toBe(200);
    expect(response.body.data.sections).toHaveLength(17);
    expect(response.body.data.choices.incidentCategories).toContain('fire_or_dangerous_occurrence');
  });

  it('allows one report per week for the same clerk of works', async () => {
    await start('cow', weekOf(1));
    expect((await fx.post('cow', R(), { ...weekOf(1), structured: true })).status).toBe(409);
    expect((await fx.post('contractor', R(), { ...weekOf(1), structured: true })).status).toBe(400);
    expect((await fx.post('cow', R(), { ...weekOf(9), narrative: 'The older form still works.', reportedPercent: 10 })).status).toBe(201);
  });

  it('saves a section, marks it, and keeps the overall percentage for the Progress pages', async () => {
    const report = await start('cow', weekOf(2));
    const after = await savedOk('cow', report, 'summary', SUMMARY);
    expect(after.completeness['summary']).toBe('complete');
    expect(after['reportedPercent']).toBe(42);
    expect(after['narrative']).toBe('Slab bay 3 cast');
  });

  it('refuses a bad section without touching the others, and a stale version', async () => {
    const report = await start('cow', weekOf(3));
    const good = await savedOk('cow', report, 'matters', MATTERS);
    const bad = await save('cow', good, 'labour', { trades: ['Masons'], days: { [dayOf(3, 1)]: { counts: { Masons: 5 }, men: 3, women: 1, pwd: 0, plant: 0 } } });
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toMatch(/must equal/);
    expect((await reload('cow', good)).completeness['matters']).toBe('complete');
    expect((await save('cow', report, 'matters', MATTERS)).status).toBe(409);
    expect((await save('cow', good, 'nonsense', {})).status).toBe(404);
    expect((await save('cow', good, 'photos', {})).status).toBe(400);
  });

  it('works out labour totals and incident counts on the server', async () => {
    const report = await start('cow', weekOf(4));
    const after = await savedOk('cow', await savedOk('cow', report, 'labour', labourFor(4)), 'incidents', incidentsFor(4));
    expect(after.derived.labour.week).toMatchObject({ men: 11, women: 3 });
    expect(after.derived.incidents.toDate['near_miss']).toBe(1);
  });

  it('will not submit until every required section is complete and a photograph is attached, then the project manager can sign it off', async () => {
    let report = await start('cow', weekOf(5));
    let attempt = await fx.post('cow', `${R(report.id)}/submit`, { expectedVersion: report.version });
    expect(attempt.status).toBe(400);
    expect(attempt.body.error.message).toMatch(/Finish these sections/);
    report = await fillAll('cow', report, 5);
    expect(report.completeness['photos']).toBe('not_started');
    attempt = await fx.post('cow', `${R(report.id)}/submit`, { expectedVersion: report.version });
    expect(attempt.status).toBe(400);
    expect(attempt.body.error.message).toMatch(/Progress photographs/);
    await photo('cow', report);
    report = await reload('cow', report);
    expect(report.completeness['photos']).toBe('complete');
    attempt = await fx.post('cow', `${R(report.id)}/submit`, { expectedVersion: report.version });
    expect(attempt.status, JSON.stringify(attempt.body)).toBe(200);
    expect((await save('cow', attempt.body.data, 'matters', MATTERS)).status).toBe(409);
    const signed = await fx.post('pm', `${R(report.id)}/sign-off`, { expectedVersion: attempt.body.data.version, verifiedPercent: 42 });
    expect(signed.status).toBe(200);
  });

  it('counts incidents to date across the author\'s earlier sent reports', async () => {
    const first = await start('cow', weekOf(6));
    let filled = await fillAll('cow', first, 6);
    await photo('cow', filled);
    filled = await reload('cow', filled);
    expect((await fx.post('cow', `${R(first.id)}/submit`, { expectedVersion: filled.version })).status).toBe(200);
    const second = await start('cow', weekOf(7));
    const after = await savedOk('cow', second, 'incidents', incidentsFor(7));
    expect(after.derived.incidents.toDate['near_miss']).toBe(3); // weeks 5 and 6 (both sent) plus this week
    expect(after.content.sections['ppe']).toBeDefined();
    expect(after.content.saved).toContain('incidents');
    expect(after.content.sections['labour']).toBeDefined();
  });

  it('lets only the author fill it in, and the contractor never sees it', async () => {
    const report = await start('cow', weekOf(8));
    expect((await save('pm', report, 'matters', MATTERS)).status).toBe(403);
    expect((await fx.get('contractor', R(report.id))).status).toBe(404);
    expect((await fx.patch('cow', R(report.id), { expectedVersion: report.version, narrative: 'Typed straight in.' })).status).toBe(409);
  });
});

describe('the weekly report PDF', () => {
  beforeAll(async () => {
    fx = await buildFixture();
    await db.update(projects).set({ plannedStartDate: '2026-11-04', description: 'Construction of a two-classroom block' }).where(eq(projects.id, fx.projectId));
  });
  const pdf = (who: string, id: string) => fx.get(who, `${R(id)}/pdf`).buffer(true).parse((res, done) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => done(null, Buffer.concat(chunks))); });

  it('gives the author a preview while writing, then the project manager once sent, and never the contractor', async () => {
    const report = await fillAll('cow', await start('cow', weekOf(20)), 20);
    await photo('cow', report);
    const preview = await pdf('cow', report.id);
    expect(preview.status).toBe(200);
    expect(preview.headers['content-type']).toBe('application/pdf');
    expect(preview.headers['content-disposition']).toContain(`${report.documentNumber}.pdf`);
    expect((preview.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    expect((await pdf('pm', report.id)).status).toBe(404);
    const current = await reload('cow', report);
    expect((await fx.post('cow', `${R(report.id)}/submit`, { expectedVersion: current.version })).status).toBe(200);
    expect((await pdf('pm', report.id)).status).toBe(200);
    expect((await pdf('contractor', report.id)).status).toBe(404);
  });

  it('refuses the older free-text report', async () => {
    const old = await fx.post('cow', R(), { ...weekOf(21), narrative: 'The older form.', reportedPercent: 5 });
    expect((await pdf('cow', old.body.data.id)).status).toBe(409);
  });
});

describe('the Monday request', () => {
  beforeAll(async () => {
    fx = await buildFixture();
  });
  const MONDAY = new Date('2026-11-23T05:00:00Z'); // 08:00 on Monday in Nairobi

  it('knows a Monday in Nairobi, including late Sunday night in UTC', () => {
    expect(nairobiDay(MONDAY).isMonday).toBe(true);
    expect(nairobiDay(new Date('2026-11-22T22:30:00Z'))).toEqual({ date: '2026-11-23', isMonday: true });
    expect(nairobiDay(new Date('2026-11-24T05:00:00Z')).isMonday).toBe(false);
  });

  it('asks the clerk of works for the week once, only on a Monday, and the report answers it', async () => {
    expect(await createWeeklyRequests(new Date('2026-11-24T05:00:00Z'))).toBe(0);
    expect(await createWeeklyRequests(MONDAY)).toBe(1);
    expect(await createWeeklyRequests(MONDAY)).toBe(0);
    const asked = (await fx.get('cow', `${P()}/progress/requests`)).body.data as { id: string; kind: string; periodStart: string; periodEnd: string; dueDate: string; status: string }[];
    const request = asked.find((r) => r.periodStart === '2026-11-23')!;
    expect(request).toMatchObject({ kind: 'weekly', periodEnd: '2026-11-28', dueDate: '2026-11-28', status: 'open' });
    const started = await fx.post('cow', R(), { periodStart: request.periodStart, periodEnd: request.periodEnd, requestId: request.id, structured: true });
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    expect((await fx.get('contractor', `${P()}/progress/requests`)).body.data.some((r: { id: string }) => r.id === request.id)).toBe(false);
  });
});

describe('alerts about reports', () => {
  beforeAll(async () => {
    fx = await buildFixture();
    await db.update(projects).set({ plannedStartDate: '2026-11-04' }).where(eq(projects.id, fx.projectId));
  });
  const told = async (userId: string, event: string) => db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.event, event)));

  it('tells the clerk of works about the Monday request, and the project manager is not told about their own', async () => {
    expect(await createWeeklyRequests(new Date('2026-11-30T05:00:00Z'))).toBe(1);
    const [note] = await told(fx.ids['cow']!, 'report.requested');
    expect(note).toMatchObject({ category: 'report', entityType: 'report_request', title: 'Report due: Weekly report, 30/11/2026 to 05/12/2026' });
    expect(note!.body).toContain('Due 05/12/2026');
    expect(await told(fx.ids['pm']!, 'report.requested')).toHaveLength(0);
  });

  it('tells the project manager when it is sent, then the author when it is returned and when it is signed off', async () => {
    const report = await fillAll('cow', await start('cow', weekOf(30)), 30);
    await photo('cow', report);
    let current = await reload('cow', report);
    expect((await fx.post('cow', `${R(report.id)}/submit`, { expectedVersion: current.version })).status).toBe(200);
    const sent = await told(fx.ids['pm']!, 'report.submitted');
    expect(sent.find((n) => n.entityId === report.id)).toMatchObject({ category: 'report', entityType: 'progress_report' });
    expect(await told(fx.ids['cow']!, 'report.submitted')).toHaveLength(0);

    current = await reload('pm', report);
    expect((await fx.post('pm', `${R(report.id)}/return`, { expectedVersion: current.version, reason: 'Add the labour for Friday' })).status).toBe(200);
    expect((await told(fx.ids['cow']!, 'report.returned')).find((n) => n.entityId === report.id)?.body).toBe('Add the labour for Friday');

    current = await reload('cow', report);
    expect((await fx.post('cow', `${R(report.id)}/submit`, { expectedVersion: current.version })).status).toBe(200);
    current = await reload('pm', report);
    expect((await fx.post('pm', `${R(report.id)}/sign-off`, { expectedVersion: current.version, verifiedPercent: 42 })).status).toBe(200);
    expect((await told(fx.ids['cow']!, 'report.signed_off')).find((n) => n.entityId === report.id)).toMatchObject({ category: 'report' });
  });

  it('tells the person a report was asked from when the project manager asks for a special one', async () => {
    const asked = await fx.post('pm', `${P()}/progress/requests`, { requestedFromRole: 'clerk_of_works', kind: 'special', periodStart: '2026-12-07', periodEnd: '2026-12-09', dueDate: '2026-12-10' });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    const note = (await told(fx.ids['cow']!, 'report.requested')).find((n) => n.entityId === asked.body.data.id);
    expect(note?.title).toBe('Report due: Special report, 07/12/2026 to 09/12/2026');
  });
});

describe('the week\'s own records in the report', () => {
  beforeAll(async () => {
    fx = await buildFixture();
    await db.update(projects).set({ plannedStartDate: '2026-11-04' }).where(eq(projects.id, fx.projectId));
  });

  it('lists the instructions issued and the inspections closed during the period, and nothing else', async () => {
    const base = { projectId: fx.projectId, body: 'Details', createdBy: fx.ids['pm']! };
    await db.insert(instructions).values([
      { ...base, reference: 'INS-9001', title: 'Inside the week', status: 'issued', issuedAt: new Date('2026-11-18T07:00:00Z') },
      { ...base, reference: 'INS-9002', title: 'The week before', status: 'issued', issuedAt: new Date('2026-11-10T07:00:00Z') },
      { ...base, reference: 'INS-9003', title: 'Still a draft', status: 'draft' },
    ]);
    await db.insert(siteVisits).values([
      { projectId: fx.projectId, reference: 'SV-9001', purpose: 'Closed in the week', status: 'closed', completedAt: new Date('2026-11-19T10:00:00Z'), requestedBy: fx.ids['pm']! },
      { projectId: fx.projectId, reference: 'SV-9002', purpose: 'Still open', status: 'open', requestedBy: fx.ids['pm']! },
    ]);
    const report = await start('cow', WEEK('2026-11-16', '2026-11-21'));
    const derived = report.derived as unknown as { instructionsIssued: { reference: string }[]; inspectionsClosed: { reference: string }[] };
    expect(derived.instructionsIssued.map((i) => i.reference)).toEqual(['INS-9001']);
    expect(derived.inspectionsClosed.map((v) => v.reference)).toEqual(['SV-9001']);
  });
});

describe('the optional sections the project manager switches on', () => {
  beforeAll(async () => {
    fx = await buildFixture();
    await db.update(projects).set({ plannedStartDate: '2026-11-04' }).where(eq(projects.id, fx.projectId));
  });
  const sections = (who: string) => fx.get(who, `${P()}/report-template`).then((r) => r.body.data as { sections: { key: string }[]; enabled: string[]; optional: { key: string }[] });

  it('leaves them out until switched on, then offers them, and only the project manager may switch', async () => {
    const before = await sections('cow');
    expect(before.enabled).toEqual([]);
    expect(before.optional.map((s) => s.key)).toEqual(['targets', 'meetings', 'rfis', 'variations', 'equipment']);
    expect(before.sections.some((s) => s.key === 'equipment')).toBe(false);
    expect((await fx.put('cow', `${P()}/report-sections`, { sections: ['equipment'] })).status).toBe(403);
    expect((await fx.put('contractor', `${P()}/report-sections`, { sections: ['equipment'] })).status).toBe(403);
    const on = await fx.put('pm', `${P()}/report-sections`, { sections: ['equipment', 'meetings', 'labour'] });
    expect(on.status, JSON.stringify(on.body)).toBe(200);
    expect(on.body.data.enabled).toEqual(['meetings', 'equipment']); // only optional sections count, in report order
    const after = await sections('cow');
    expect(after.sections.map((s) => s.key)).toContain('equipment');
    expect(after.sections.map((s) => s.key)).not.toContain('rfis');
  });

  it('refuses a section that is switched off, saves one that is on, and never holds up sending', async () => {
    const report = await start('cow', weekOf(40));
    expect((await save('cow', report, 'rfis', { none: true, items: [] })).status).toBe(400);
    const equipment = { none: false, items: [{ name: 'Excavator', number: 1, work: 'Trenching', hours: 12 }] };
    expect((await save('cow', report, 'equipment', { none: false, items: [{ name: 'Excavator', number: 0, work: '', hours: 12 }] })).status).toBe(400);
    const saved = await savedOk('cow', report, 'equipment', equipment);
    expect(saved.completeness['equipment']).toBe('complete');
    expect(saved.completeness['rfis']).toBeUndefined();
    const meeting = await savedOk('cow', saved, 'meetings', { none: false, items: [{ date: dayOf(40, 1), subject: 'Progress meeting', notes: 'Trusses agreed' }] });
    expect(meeting.completeness['meetings']).toBe('complete');
    expect((await fx.put('cow', `${R(report.id)}/sections/meetings`, {})).status).toBe(404);
  });

  it('keeps a filled section in its report after it is switched off', async () => {
    const report = await start('cow', weekOf(41));
    const filled = await savedOk('cow', report, 'equipment', { none: true, items: [] });
    expect((await fx.put('pm', `${P()}/report-sections`, { sections: [] })).status).toBe(200);
    expect((await reload('cow', filled)).completeness['equipment']).toBe('complete');
    expect((await save('cow', await reload('cow', filled), 'equipment', { none: true, items: [] })).status).toBe(200);
  });
});

describe('targets and deviation', () => {
  beforeAll(async () => {
    fx = await buildFixture();
    await db.update(projects).set({ plannedStartDate: '2026-11-04' }).where(eq(projects.id, fx.projectId));
    expect((await fx.put('pm', `${P()}/report-sections`, { sections: ['targets'] })).status).toBe(200);
  });

  it('works out last week\'s target against this week\'s progress, and the gap', async () => {
    let first = await fillAll('cow', await start('cow', weekOf(50)), 50);
    first = await savedOk('cow', first, 'targets', { items: [{ id: 'a1', nextTarget: 60 }] });
    expect((first.derived as unknown as { targets: { previousTarget: number | null; nextTarget: number | null }[] }).targets[0]).toMatchObject({ previousTarget: null, nextTarget: 60 });
    await photo('cow', first);
    first = await reload('cow', first);
    expect((await fx.post('cow', `${R(first.id)}/submit`, { expectedVersion: first.version })).status).toBe(200);

    const second = await start('cow', weekOf(51));
    const carried = (second.content.sections['activities'] as { items: { id: string; previousPercent: number | null }[] }).items[0]!;
    expect(carried).toMatchObject({ id: 'a1', previousPercent: 40 });
    const after = await savedOk('cow', second, 'activities', { items: [{ id: 'a1', name: 'Slab', percent: 55, previousPercent: 40, status: 'Bay 4 cast' }] });
    expect((after.derived as unknown as { targets: unknown[] }).targets).toEqual([{ id: 'a1', name: 'Slab', percent: 55, previousTarget: 60, deviation: -5, nextTarget: null }]);
  });

  it('refuses a target above 100', async () => {
    const report = await start('cow', weekOf(52));
    expect((await save('cow', report, 'targets', { items: [{ id: 'a1', nextTarget: 120 }] })).status).toBe(400);
  });
});
