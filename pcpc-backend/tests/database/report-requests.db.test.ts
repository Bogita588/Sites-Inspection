import { beforeAll, describe, expect, it, vi } from 'vitest';
import { buildFixture, type Fixture } from '../setup/fixture.js';

vi.hoisted(() => {
  process.env['RATE_LIMIT_MAX'] = '100000';
});

let fx: Fixture;
const P = () => `/projects/${fx.projectId}`;
const Q = (id?: string) => (id ? `${P()}/progress/requests/${id}` : `${P()}/progress/requests`);
const R = `/progress/reports`;
const WEEK = (over: object = {}) => ({ requestedFromRole: 'contractor_representative', kind: 'weekly', periodStart: '2026-11-09', periodEnd: '2026-11-15', dueDate: '2026-11-17', ...over });
const DRAFT = (over: object = {}) => ({ periodStart: '2026-11-09', periodEnd: '2026-11-15', narrative: 'Columns cast up to Level 2 and block work started.', reportedPercent: 36, ...over });

const ask = async (over: object = {}) => {
  const made = await fx.post('pm', Q(), WEEK(over));
  expect(made.status).toBe(201);
  return made.body.data as { id: string; version: number; status: string; overdue: boolean; report: unknown };
};
const mine = async (who: string) => (await fx.get(who, Q())).body.data as { id: string; status: string; overdue: boolean; report: { id: string; status: string } | null }[];

describe('asking for a report', () => {
  beforeAll(async () => {
    fx = await buildFixture();
  });

  it('is done by the project manager only, and a due date in the past shows as overdue', async () => {
    for (const who of ['contractor', 'cow', 'consultant', 'mce', 'client']) expect((await fx.post(who, Q(), WEEK())).status, who).toBe(403);
    const made = await ask();
    expect(made).toMatchObject({ status: 'open', overdue: true, report: null });
    const future = await ask({ dueDate: '2099-01-01', kind: 'monthly' });
    expect(future.overdue).toBe(false);
  });

  it('can be addressed to the clerk of works, and refuses a period that ends before it starts', async () => {
    expect((await fx.post('pm', Q(), WEEK({ requestedFromRole: 'clerk_of_works' }))).status).toBe(201);
    expect((await fx.post('pm', Q(), WEEK({ periodEnd: '2026-11-01' }))).status).toBe(400);
    expect((await fx.post('pm', Q(), WEEK({ kind: 'daily' }))).status).toBe(400);
  });

  it('shows each person only the requests addressed to their role, and the project manager all of them', async () => {
    const forContractor = await mine('contractor');
    expect(forContractor.length).toBeGreaterThan(0);
    const forCow = await mine('cow');
    expect(forCow.length).toBe(1);
    expect((await mine('pm')).length).toBeGreaterThanOrEqual(forContractor.length + forCow.length);
    expect(await mine('client')).toEqual([]);
    expect(await mine('consultant')).toEqual([]);
  });
});

describe('answering a request', () => {
  beforeAll(async () => {
    fx = await buildFixture();
  });

  it('is answered by writing and sending a report for it', async () => {
    const request = await ask();
    const draft = await fx.post('contractor', `${P()}${R}`, DRAFT({ requestId: request.id }));
    expect(draft.status).toBe(201);
    expect(draft.body.data.requestId).toBe(request.id);
    expect((await mine('contractor')).find((r) => r.id === request.id)).toMatchObject({ status: 'open', report: { status: 'draft' } });

    // A second report cannot be started for the same request.
    expect((await fx.post('contractor', `${P()}${R}`, DRAFT({ requestId: request.id }))).status).toBe(409);

    const sent = await fx.post('contractor', `${P()}${R}/${draft.body.data.id}/submit`, { expectedVersion: draft.body.data.version });
    expect(sent.status).toBe(200);
    expect((await mine('contractor')).find((r) => r.id === request.id)).toMatchObject({ status: 'submitted', overdue: false });
  });

  it('cannot be answered with a report from the wrong role, or for a request that does not exist', async () => {
    const request = await ask({ requestedFromRole: 'clerk_of_works' });
    expect((await fx.post('contractor', `${P()}${R}`, DRAFT({ requestId: request.id }))).status).toBe(403);
    expect((await fx.post('contractor', `${P()}${R}`, DRAFT({ requestId: '00000000-0000-4000-8000-000000000000' }))).status).toBe(400);
  });

  it('can be skipped by the person it was asked from, with a reason, and not by anyone else', async () => {
    const request = await ask();
    expect((await fx.post('contractor', `${Q(request.id)}/skip`, { expectedVersion: request.version, reason: '' })).status).toBe(400);
    expect((await fx.post('cow', `${Q(request.id)}/skip`, { expectedVersion: request.version, reason: 'Not mine to answer' })).status).toBe(404);
    expect((await fx.post('pm', `${Q(request.id)}/skip`, { expectedVersion: request.version, reason: 'No work this week' })).status).toBe(403);
    const skipped = await fx.post('contractor', `${Q(request.id)}/skip`, { expectedVersion: request.version, reason: 'Site closed for the week' });
    expect(skipped.status).toBe(200);
    expect(skipped.body.data).toMatchObject({ status: 'skipped', skipReason: 'Site closed for the week', overdue: false });
    // A skipped request is closed: it cannot be skipped again or answered.
    expect((await fx.post('contractor', `${Q(request.id)}/skip`, { expectedVersion: skipped.body.data.version, reason: 'Again' })).status).toBe(409);
    expect((await fx.post('contractor', `${P()}${R}`, DRAFT({ requestId: request.id }))).status).toBe(409);
  });

  it('cannot be skipped once a report has been started for it', async () => {
    const request = await ask();
    await fx.post('contractor', `${P()}${R}`, DRAFT({ requestId: request.id }));
    expect((await fx.post('contractor', `${Q(request.id)}/skip`, { expectedVersion: request.version, reason: 'Changed my mind' })).status).toBe(409);
  });

  it('can be cancelled by the project manager while it is open, and by nobody else', async () => {
    const request = await ask();
    expect((await fx.post('contractor', `${Q(request.id)}/cancel`, { expectedVersion: request.version })).status).toBe(403);
    const cancelled = await fx.post('pm', `${Q(request.id)}/cancel`, { expectedVersion: request.version });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('cancelled');
    expect((await fx.post('pm', `${Q(request.id)}/cancel`, { expectedVersion: cancelled.body.data.version })).status).toBe(409);
  });
});

describe('who sees reports', () => {
  beforeAll(async () => {
    fx = await buildFixture();
  });

  it('keeps the contractor and the clerk of works from each other\'s reports at every stage', async () => {
    const a = await fx.post('contractor', `${P()}${R}`, DRAFT());
    const b = await fx.post('cow', `${P()}${R}`, DRAFT());
    for (const report of [a.body.data, b.body.data]) await fx.post(report === a.body.data ? 'contractor' : 'cow', `${P()}${R}/${report.id}/submit`, { expectedVersion: report.version });
    const idsOf = async (who: string) => ((await fx.get(who, `${P()}${R}`)).body.data as { id: string }[]).map((r) => r.id);
    expect(await idsOf('contractor')).toEqual([a.body.data.id]);
    expect(await idsOf('cow')).toEqual([b.body.data.id]);
    expect(await idsOf('pm')).toEqual(expect.arrayContaining([a.body.data.id, b.body.data.id]));
  });
});
