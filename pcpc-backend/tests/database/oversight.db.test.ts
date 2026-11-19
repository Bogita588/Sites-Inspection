import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { instructions } from '../../src/database/schema/site-operations.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

// Fixed timestamps in March 2030, so every figure below is exact. Steps are written into the audit trail directly, the way the
// transitions write them, so that the times between them are known.
const H = 3_600_000;
const DAY = 24 * H;
const t = (iso: string) => new Date(`2030-03-${iso}Z`);

let f: Fixture;
const P = () => `/projects/${f.projectId}`;
const ids: Record<string, string> = {};

async function make(key: string, over: { assigned?: boolean; status: string; issuedAt: Date; dueDate: string }) {
  const created = await f.post('consultant', `${P()}/instructions`, {
    instructionType: 'work_sequence',
    dueDate: '2099-01-01',
    title: `Instruction ${key}`,
    body: 'Do the work described here',
    ...(over.assigned === false ? {} : { assignedProjectOrganisationId: f.ids['contractorOrg'] }),
  });
  expect(created.status, key).toBe(201);
  const id = created.body.data.id as string;
  expect((await f.post('consultant', `${P()}/instructions/${id}/transitions`, { to: 'issued' })).status).toBe(200);
  await db.update(instructions).set({ status: over.status, issuedAt: over.issuedAt, dueDate: over.dueDate }).where(eq(instructions.id, id));
  ids[key] = id;
  return id;
}
const step = (key: string, to: string, from: string, at: Date) =>
  db.insert(auditLogs).values({ action: `instruction.${to}`, entityType: 'instruction', entityId: ids[key]!, projectId: f.projectId, previousValue: { status: from }, newValue: { status: to }, occurredAt: at });

beforeAll(async () => {
  f = await buildFixture();
  // A: acknowledged in 4 h, submitted after 24 h, checked on site 6 h later, closed 24 h after that.
  await make('A', { status: 'completed', issuedAt: t('02T00:00:00'), dueDate: '2030-03-10' });
  await step('A', 'acknowledged', 'issued', t('02T04:00:00'));
  await step('A', 'submitted_for_verification', 'in_progress', t('03T00:00:00'));
  await step('A', 'site_verified', 'submitted_for_verification', t('03T06:00:00'));
  await step('A', 'completed', 'site_verified', t('04T06:00:00'));
  // B: acknowledged in 8 h, submitted after 48 h, sent back; overdue.
  await make('B', { status: 'in_progress', issuedAt: t('05T00:00:00'), dueDate: '2020-01-10' });
  await step('B', 'acknowledged', 'issued', t('05T08:00:00'));
  await step('B', 'submitted_for_verification', 'in_progress', t('07T00:00:00'));
  await step('B', 'in_progress', 'submitted_for_verification', t('08T00:00:00'));
  // C: never acknowledged, and older overdue than B.
  await make('C', { status: 'issued', issuedAt: t('06T00:00:00'), dueDate: '2020-01-05' });
  // D: no contractor assigned.
  await make('D', { assigned: false, status: 'issued', issuedAt: t('07T00:00:00'), dueDate: '2099-01-01' });
  // E and F: waiting for verification now, for 10 and 3 days.
  await make('E', { status: 'submitted_for_verification', issuedAt: new Date(), dueDate: '2099-01-01' });
  await step('E', 'submitted_for_verification', 'in_progress', new Date(Date.now() - 10 * DAY));
  await make('F', { status: 'site_verified', issuedAt: new Date(), dueDate: '2099-01-01' });
  await step('F', 'site_verified', 'submitted_for_verification', new Date(Date.now() - 3 * DAY));
});

const summary = async (who: string, month = '2030-03') => {
  const response = await f.get(who, `/oversight/summary?month=${month}`);
  expect(response.status, who).toBe(200);
  return response.body.data as any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

describe('who may see the management view', () => {
  it('is the main consultant (every project) and the project manager (their own), and nobody else', async () => {
    expect((await summary('mce')).projectsCovered).toBe(1);
    expect((await summary('pm')).projectsCovered).toBe(1);
    for (const who of ['consultant', 'cow', 'contractor', 'client', 'ict']) expect((await f.get(who, '/oversight/summary')).status, who).toBe(403);
    expect((await request(f.app).get('/api/v1/oversight/summary')).status).toBe(401);
  });

  it('shows a project manager only the projects they manage, and the main consultant all of them', async () => {
    const created = await f.post('ict', '/projects', { reference: 'PRJ-T-002', name: 'Another project', lifecyclePhase: 'in_progress', projectManagerUserId: f.ids['consultant'] });
    expect(created.status).toBe(201);
    expect((await summary('mce')).projectsCovered).toBe(2);
    const own = await summary('pm');
    expect(own.projectsCovered).toBe(1);
    expect(own.monthly.map((row: { name: string }) => row.name)).toEqual(['Test Project']);
  });

  it('refuses a month that is not a month', async () => {
    expect((await f.get('mce', '/oversight/summary?month=2030-13')).status).toBe(400);
    expect((await f.get('mce', '/oversight/summary?month=March')).status).toBe(400);
  });
});

describe('overdue instructions', () => {
  it('counts what is past its due date and not closed, per project, with the most late first', async () => {
    const { overdue } = await summary('pm');
    expect(overdue.total).toBe(2);
    expect(overdue.projects).toEqual([expect.objectContaining({ name: 'Test Project', count: 2 })]);
    expect(overdue.worst.map((row: { instructionId: string }) => row.instructionId)).toEqual([ids['C'], ids['B']]);
    expect(overdue.worst[0].daysLate).toBeGreaterThan(overdue.worst[1].daysLate);
    expect(overdue.worst[0]).toMatchObject({ contractor: 'BuildCo', dueDate: '2020-01-05', status: 'issued' });
  });
});

describe('how fast each contractor responds', () => {
  it('gives, for the month, the instructions issued, the median hours to acknowledge and to submit, what is unacknowledged and what was sent back', async () => {
    const { contractors } = await summary('pm');
    const builder = contractors.find((row: { contractor: string }) => row.contractor === 'BuildCo');
    expect(builder).toMatchObject({ issued: 3, medianHoursToAcknowledge: 6, medianHoursToSubmit: 36, unacknowledgedNow: 1, sentBack: 1 });
  });

  it('puts work with no contractor assigned in an Unassigned row', async () => {
    const { contractors } = await summary('pm');
    expect(contractors.find((row: { contractor: string }) => row.contractor === 'Unassigned')).toMatchObject({ issued: 1, unacknowledgedNow: 1, sentBack: 0, medianHoursToAcknowledge: null });
  });
});

describe('where verification is waiting', () => {
  it('shows what waits on the clerk of works and on the project manager now, how long, and the median time each step took in the month', async () => {
    const { verification } = await summary('pm');
    expect(verification.clerkOfWorks).toMatchObject({ waitingNow: 1, oldestDays: 10, medianHoursThisMonth: 6, finishedThisMonth: 1 });
    expect(verification.projectManager).toMatchObject({ waitingNow: 1, oldestDays: 3, medianHoursThisMonth: 24, finishedThisMonth: 1 });
    expect(verification.oldest.map((row: { instructionId: string; waitingOn: string }) => [row.instructionId, row.waitingOn])).toEqual([
      [ids['E'], 'clerk_of_works'],
      [ids['F'], 'project_manager'],
    ]);
  });
});

describe('how each project did in the month', () => {
  it('counts issued, closed, sent back and open, with the month before beside it', async () => {
    const { monthly } = await summary('pm');
    expect(monthly).toEqual([expect.objectContaining({ name: 'Test Project', issued: 4, closed: 1, sentBack: 1, openNow: 5, previous: { issued: 0, closed: 0 } })]);
  });

  it('reads the month before correctly: asking for April shows March as the previous month', async () => {
    const { monthly } = await summary('pm', '2030-04');
    expect(monthly[0]).toMatchObject({ issued: 0, closed: 0, previous: { issued: 4, closed: 1 } });
  });
});
