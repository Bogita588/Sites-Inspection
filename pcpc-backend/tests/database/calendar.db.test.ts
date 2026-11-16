import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { extensionRequests } from '../../src/database/schema/progress.js';
import { projects } from '../../src/database/schema/projects.js';
import { instructions, siteVisits } from '../../src/database/schema/site-operations.js';
import { revisedEnd } from '../../src/features/calendar/calendar.service.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
const P = () => `/projects/${f.projectId}`;
const ids: Record<string, string> = {};

async function instruction(key: string, dueDate: string, over: { visibility?: string; status?: string } = {}) {
  const created = await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2099-01-01', title: `Instruction ${key}`, body: 'Do the work described here', assignedProjectOrganisationId: f.ids['contractorOrg'] });
  expect(created.status, key).toBe(201);
  const id = created.body.data.id as string;
  expect((await f.post('consultant', `${P()}/instructions/${id}/transitions`, { to: 'issued' })).status).toBe(200);
  await db.update(instructions).set({ dueDate, ...(over.visibility ? { visibility: over.visibility } : {}), ...(over.status ? { status: over.status } : {}) }).where(eq(instructions.id, id));
  ids[key] = id;
}
async function inspection(key: string, scheduledAt: string) {
  const created = await f.post('consultant', `${P()}/site-visits`, { purpose: `Inspection ${key}`, scheduledAt });
  expect(created.status, key).toBe(201);
  ids[key] = created.body.data.id as string;
}

const view = async (who: string, from = '2031-04-01', to = '2031-04-30', extra = '') => {
  const response = await f.get(who, `/calendar?from=${from}&to=${to}${extra}`);
  expect(response.status, who).toBe(200);
  return response.body.data as any; // eslint-disable-line @typescript-eslint/no-explicit-any
};
const titles = (data: { events: { title: string }[] }) => data.events.map((event) => event.title);

beforeAll(async () => {
  f = await buildFixture();
  await db.update(projects).set({ plannedStartDate: '2031-01-10', plannedEndDate: '2031-12-20' }).where(eq(projects.id, f.projectId));
  await inspection('IN-APR', '2031-04-15T09:00:00+03:00');
  await inspection('IN-MAY', '2031-05-20T09:00:00+03:00');
  // Just past midnight on 1 May in Nairobi is still 30 April in UTC: the padding must keep it.
  await inspection('IN-EDGE', '2031-05-01T00:30:00+03:00');
  await inspection('IN-OLD', '2020-02-10T09:00:00+03:00');
  await instruction('DUE-APR', '2031-04-20');
  await instruction('DUE-INTERNAL', '2031-04-22', { visibility: 'internal' });
  await instruction('DUE-DONE', '2031-04-23', { status: 'completed' });
  await instruction('DUE-OLD', '2020-02-11');
});

describe('who sees what', () => {
  it('needs a signed-in person', async () => {
    expect((await request(f.app).get('/api/v1/calendar?from=2031-04-01&to=2031-04-30')).status).toBe(401);
  });

  it('shows the project, its inspections and its deadlines to a consultant', async () => {
    const data = await view('consultant');
    expect(data.projects.map((p: { name: string }) => p.name)).toEqual(['Test Project']);
    expect(titles(data)).toEqual(expect.arrayContaining(['Inspection IN-APR', 'Instruction DUE-APR', 'Instruction DUE-INTERNAL']));
  });

  it('keeps an internal instruction away from the contractor and the client, but shows them the rest', async () => {
    for (const who of ['contractor', 'client']) {
      const data = await view(who);
      expect(titles(data), who).toContain('Instruction DUE-APR');
      expect(titles(data), who).not.toContain('Instruction DUE-INTERNAL');
    }
  });

  it('leaves out finished instructions and inspections outside the dates asked for', async () => {
    const data = await view('consultant');
    expect(titles(data)).not.toContain('Instruction DUE-DONE');
    expect(titles(data)).not.toContain('Inspection IN-MAY');
    expect(titles(data)).not.toContain('Inspection IN-OLD');
  });

  it('shows the main consultant every project, and nobody a project they are not on', async () => {
    const another = await f.post('ict', '/projects', { reference: 'PRJ-T-002', name: 'Another project', lifecyclePhase: 'implementation' });
    expect(another.status).toBe(201);
    expect((await view('mce')).projects.map((p: { name: string }) => p.name)).toEqual(['Another project', 'Test Project']);
    expect((await view('contractor')).projects.map((p: { name: string }) => p.name)).toEqual(['Test Project']);
  });

  it('shows nothing for a project the person cannot see', async () => {
    const other = (await f.get('mce', '/projects')).body.data.find((p: { name: string }) => p.name === 'Another project').id as string;
    const data = await view('contractor', '2031-04-01', '2031-04-30', `&projectId=${other}`);
    expect(data.projects).toEqual([]);
    expect(data.events).toEqual([]);
  });

  it('narrows to one project when asked', async () => {
    const data = await view('consultant', '2031-04-01', '2031-04-30', `&projectId=${f.projectId}`);
    expect(data.projects).toHaveLength(1);
  });
});

describe('what an event says', () => {
  it('flags what is past its date, and not what is ahead', async () => {
    const old = await view('consultant', '2020-02-01', '2020-02-28');
    expect(old.events.every((event: { overdue: boolean }) => event.overdue)).toBe(true);
    expect(titles(old)).toEqual(expect.arrayContaining(['Inspection IN-OLD', 'Instruction DUE-OLD']));
    const ahead = await view('consultant');
    expect(ahead.events.some((event: { overdue: boolean }) => event.overdue)).toBe(false);
  });

  it('gives an inspection as a moment and a deadline as a day', async () => {
    const data = await view('consultant');
    const visit = data.events.find((event: { title: string }) => event.title === 'Inspection IN-APR');
    const due = data.events.find((event: { title: string }) => event.title === 'Instruction DUE-APR');
    expect(visit).toMatchObject({ kind: 'inspection', entityId: ids['IN-APR'], date: '2031-04-15T06:00:00.000Z' });
    expect(due).toMatchObject({ kind: 'instruction_due', entityId: ids['DUE-APR'], date: '2031-04-20' });
  });

  it('keeps an inspection just after midnight in the month before in UTC, so the screen can place it on the viewer’s day', async () => {
    expect(titles(await view('consultant'))).toContain('Inspection IN-EDGE');
  });

  it('lists the events in date order', async () => {
    const dates = (await view('consultant')).events.map((event: { date: string }) => event.date);
    expect(dates).toEqual([...dates].sort());
  });
});

describe('project dates', () => {
  it('moves the end on by the days granted, and only those', async () => {
    const base = { projectId: f.projectId, requestedBy: f.ids['contractor']!, reason: 'Rain' };
    const decided = { decidedBy: f.ids['pm']!, decidedAt: new Date(), decisionReason: 'Decided' };
    await db.insert(extensionRequests).values([
      { ...base, reference: 'EXT-1', requestedDays: 10, status: 'granted', grantedDays: 7, ...decided },
      { ...base, reference: 'EXT-2', requestedDays: 5, status: 'granted', grantedDays: 3, ...decided },
      { ...base, reference: 'EXT-3', requestedDays: 30, status: 'declined', ...decided },
      { ...base, reference: 'EXT-4', requestedDays: 4, status: 'requested' },
    ]);
    const project = (await view('consultant')).projects[0];
    expect(project).toMatchObject({ start: '2031-01-10', plannedEnd: '2031-12-20', revisedEnd: '2031-12-30', extensionDays: 10 });
  });

  it('works out the revised end without a database', () => {
    expect(revisedEnd('2031-12-20', 0)).toBe('2031-12-20');
    expect(revisedEnd('2031-12-25', 10)).toBe('2032-01-04');
    expect(revisedEnd('2032-02-25', 5)).toBe('2032-03-01');
    expect(revisedEnd(null, 10)).toBeNull();
  });
});

describe('the dates asked for', () => {
  it('refuses a request that is not a range of dates', async () => {
    expect((await f.get('consultant', '/calendar')).status).toBe(400);
    expect((await f.get('consultant', '/calendar?from=April&to=May')).status).toBe(400);
    expect((await f.get('consultant', '/calendar?from=2031-02-31&to=2031-03-01')).status).toBe(400);
    expect((await f.get('consultant', '/calendar?from=2031-04-30&to=2031-04-01')).status).toBe(400);
    expect((await f.get('consultant', '/calendar?from=2031-04-01&to=2031-04-30&projectId=nope')).status).toBe(400);
  });

  it('caps one request at about three months', async () => {
    expect((await f.get('consultant', '/calendar?from=2031-01-01&to=2031-04-11')).status).toBe(200);
    expect((await f.get('consultant', '/calendar?from=2031-01-01&to=2031-04-12')).status).toBe(400);
  });

  it('is only a view: nothing it reads is changed', async () => {
    const before = await db.select({ id: siteVisits.id, version: siteVisits.version }).from(siteVisits);
    await view('consultant');
    expect(await db.select({ id: siteVisits.id, version: siteVisits.version }).from(siteVisits)).toEqual(before);
  });
});

describe('history, when asked for', () => {
  it('adds closed inspections and finished instructions only with history=true', async () => {
    await db.update(siteVisits).set({ status: 'closed' }).where(eq(siteVisits.id, ids['IN-APR']!));
    const plain = await view('consultant');
    expect(plain.events.some((e: { kind: string }) => e.kind === 'inspection_done' || e.kind === 'instruction_done')).toBe(false);
    expect(titles(plain)).not.toContain('Inspection IN-APR');

    const withHistory = await view('consultant', '2031-04-01', '2031-04-30', '&history=true');
    const kinds = (withHistory.events as { kind: string; title: string }[]).map((e) => `${e.kind}:${e.title}`);
    expect(kinds).toContain('inspection_done:Inspection IN-APR');
    expect(kinds.some((k) => k.startsWith('instruction_done:'))).toBe(true);
    // Open work stays as it was.
  });

  it('keeps history inside what the person may see: a contractor sees no internal instructions in it', async () => {
    const data = await view('contractor', '2031-04-01', '2031-04-30', '&history=true');
    expect(JSON.stringify(data.events)).not.toContain('DUE-INTERNAL');
  });
});
