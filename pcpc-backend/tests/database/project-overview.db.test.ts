import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { instructions } from '../../src/database/schema/site-operations.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
const P = () => `/projects/${f.projectId}`;
type Overview = {
  view: string;
  banner: { id: string; reference: string; more: number } | null;
  waiting: { total: number; items: { kind: string; id: string; reference: string | null; overdue: boolean }[] } | null;
  overdue: { instructions: number; requests: number } | null;
  progress: { plannedPercent: number | null } | null;
  reports: { openRequests: number; overdueRequests: number; awaitingSignOff: number; signedOff: number; latest: { id: string; status: string } | null } | null;
  instructions: { total: number; overdue: number; groups: Record<string, number> } | null;
  latest: { id: string }[] | null;
  inspections: { open: number; observations: number; lastClosedAt: string | null } | null;
  activity: { action: string; entityType: string; entityId: string }[];
};
const overview = async (who: string) => {
  const response = await f.get(who, `${P()}/overview`);
  expect(response.status, `${who} ${JSON.stringify(response.body)}`).toBe(200);
  return response.body.data as Overview;
};
const issue = async (over: object = {}) => {
  const made = await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2099-01-01', body: 'Do the work described here', ...over });
  expect(made.status).toBe(201);
  const id = made.body.data.id as string;
  expect((await f.post('consultant', `${P()}/instructions/${id}/transitions`, { to: 'issued' })).status).toBe(200);
  return id;
};
const setStatus = (id: string, status: string) => db.update(instructions).set({ status }).where(eq(instructions.id, id));
const REPORT = { periodStart: '2026-11-09', periodEnd: '2026-11-15', narrative: 'Columns cast up to Level 2 and block work started.', reportedPercent: 36 };
const send = async (who: string, over: object = {}) => {
  const draft = await f.post(who, `${P()}/progress/reports`, { ...REPORT, ...over });
  expect(draft.status).toBe(201);
  const sent = await f.post(who, `${P()}/progress/reports/${draft.body.data.id}/submit`, { expectedVersion: draft.body.data.version });
  expect(sent.status).toBe(200);
  return draft.body.data.id as string;
};

beforeAll(async () => {
  f = await buildFixture();
});

describe('opening the Overview', () => {
  it('needs a signed-in person who may view the project', async () => {
    expect((await request(f.app).get(`/api/v1${P()}/overview`)).status).toBe(401);
    expect((await f.get('pm', '/projects/00000000-0000-4000-8000-000000000000/overview')).status).toBe(403);
    expect((await f.get('pm', '/projects/not-an-id/overview')).status).toBe(400);
  });

  it('gives each person their own look', async () => {
    const views = Object.fromEntries(await Promise.all(['pm', 'consultant', 'cow', 'contractor', 'mce', 'client'].map(async (who) => [who, (await overview(who)).view])));
    expect(views).toEqual({ pm: 'project_manager', consultant: 'consultant', cow: 'clerk_of_works', contractor: 'contractor', mce: 'lead', client: 'client' });
  });
});

describe('instructions, what waits on me, and what is late', () => {
  beforeAll(async () => {
    const issued = await issue(); // waits on the contractor
    const late = await issue({ dueDate: '2020-01-01' }); // the contractor's too, and overdue
    const submitted = await issue(); // waits on the clerk of works
    const verified = await issue(); // waits on the project manager
    const done = await issue();
    await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2099-01-01', body: 'A draft that nobody should count' });
    await setStatus(submitted, 'submitted_for_verification');
    await setStatus(verified, 'site_verified');
    await setStatus(done, 'completed');
    expect([issued, late]).toHaveLength(2);
  });

  it('shows the contractor what they must act on, the late one first, and counts it as overdue', async () => {
    const data = await overview('contractor');
    expect(data.waiting?.total).toBe(2);
    expect(data.waiting?.items[0]).toMatchObject({ kind: 'instruction', overdue: true });
    expect(data.overdue).toEqual({ instructions: 1, requests: 0 });
  });

  it('shows the clerk of works finished work to verify, and the project manager what the clerk of works has verified', async () => {
    expect((await overview('cow')).waiting?.total).toBe(1);
    expect((await overview('pm')).waiting?.total).toBe(1);
  });

  it('breaks the instructions into groups, without drafts', async () => {
    const data = await overview('pm');
    expect(data.instructions).toMatchObject({ total: 5, overdue: 1, groups: { issued: 2, inProgress: 0, awaitingVerification: 2, completed: 1, paused: 0 } });
  });

  it('leaves nothing waiting on the Project Lead, who sees the figures and the newest instructions', async () => {
    const data = await overview('mce');
    expect(data.waiting).toBeNull();
    expect(data.instructions?.total).toBe(5);
    expect(data.overdue?.instructions).toBe(1);
    expect(data.latest?.length).toBe(5);
  });

  it('shows the client no internal figures: no counts, no overdue, nothing waiting, and only instructions shared with them', async () => {
    const before = await overview('client');
    expect(before).toMatchObject({ waiting: null, overdue: null, instructions: null });
    expect(before.latest?.length).toBe(5);
    const hidden = before.latest![0]!.id;
    await db.update(instructions).set({ visibility: 'internal' }).where(eq(instructions.id, hidden));
    const after = await overview('client');
    expect(after.latest?.map((row) => row.id)).not.toContain(hidden);
    expect(after.activity.map((entry) => entry.entityId)).not.toContain(hidden);
    // The contractor does not see an internal instruction either; PLENG still does.
    expect((await overview('contractor')).instructions).toMatchObject({ total: 4 });
    expect((await overview('pm')).instructions).toMatchObject({ total: 5 });
    await db.update(instructions).set({ visibility: 'all_parties' }).where(eq(instructions.id, hidden));
  });

  it('names an issued instruction in the activity of those who see it, and never a draft', async () => {
    const actions = (await overview('consultant')).activity.map((entry) => entry.action);
    expect(actions).toContain('instruction.issued');
    expect(actions.every((action) => !action.endsWith('created') && !action.endsWith('draft_updated'))).toBe(true);
  });
});

describe('reports and requests', () => {
  let contractorReport = '';
  let clerkReport = '';

  beforeAll(async () => {
    const ask = (over: object) => f.post('pm', `${P()}/progress/requests`, { requestedFromRole: 'contractor_representative', kind: 'weekly', periodStart: '2026-11-09', periodEnd: '2026-11-15', dueDate: '2020-02-02', ...over });
    expect((await ask({})).status).toBe(201); // late, for the contractor
    expect((await ask({ requestedFromRole: 'clerk_of_works', dueDate: '2099-02-02' })).status).toBe(201);
    contractorReport = await send('contractor');
    clerkReport = await send('cow', { narrative: 'Site observed; slab formwork ready for inspection.' });
  });

  it('counts the open and late requests for the project manager, and only the addressed ones for the others', async () => {
    expect((await overview('pm')).reports).toMatchObject({ openRequests: 2, overdueRequests: 1 });
    expect((await overview('contractor')).reports).toMatchObject({ openRequests: 1, overdueRequests: 1 });
    expect((await overview('cow')).reports).toMatchObject({ openRequests: 1, overdueRequests: 0 });
    expect((await overview('consultant')).reports).toMatchObject({ openRequests: 0 });
  });

  it('puts the late request on the contractor\'s list of what is waiting, and the project manager\'s overdue figure', async () => {
    expect((await overview('contractor')).waiting?.items.some((item) => item.kind === 'request' && item.overdue)).toBe(true);
    expect((await overview('pm')).overdue?.requests).toBe(1);
  });

  it('lists the sent reports for the project manager to sign off', async () => {
    const data = await overview('pm');
    expect(data.reports?.awaitingSignOff).toBe(2);
    expect(data.waiting?.items.filter((item) => item.kind === 'report').map((item) => item.id).sort()).toEqual([contractorReport, clerkReport].sort());
  });

  it('keeps the contractor and the clerk of works from each other\'s reports, in the card and in the activity', async () => {
    const mine = async (who: string) => ((await overview(who)).activity.filter((entry) => entry.entityType === 'progress_report').map((entry) => entry.entityId));
    expect((await overview('contractor')).reports?.latest?.id).toBe(contractorReport);
    expect((await overview('cow')).reports?.latest?.id).toBe(clerkReport);
    expect(await mine('contractor')).toEqual([contractorReport]);
    expect(await mine('cow')).toEqual([clerkReport]);
    expect(await mine('pm')).toEqual(expect.arrayContaining([contractorReport, clerkReport]));
    expect(await mine('client')).toEqual([]);
  });

  it('shows the client only what has been signed off', async () => {
    expect((await overview('client')).reports).toMatchObject({ openRequests: 0, awaitingSignOff: 0, signedOff: 0, latest: null });
    const current = await f.get('pm', `${P()}/progress/reports/${contractorReport}`);
    const signed = await f.post('pm', `${P()}/progress/reports/${contractorReport}/sign-off`, { expectedVersion: current.body.data.report?.version ?? current.body.data.version, verifiedPercent: 30, reason: 'Measured on site: slightly less than reported.' });
    expect(signed.status).toBe(200);
    const data = await overview('client');
    expect(data.reports).toMatchObject({ signedOff: 1, awaitingSignOff: 0 });
    expect(data.progress?.plannedPercent).not.toBeUndefined();
    expect((await overview('pm')).reports).toMatchObject({ awaitingSignOff: 1, signedOff: 1 });
  });
});

describe('inspections', () => {
  it('shows the open inspection as a banner to those who may open one, and counts the open ones', async () => {
    const opened = await f.post('pm', `${P()}/site-visits`, { purpose: 'Slab check' });
    expect(opened.status).toBe(201);
    const second = await f.post('consultant', `${P()}/site-visits`, { purpose: 'Roof check' });
    expect(second.status).toBe(201);
    for (const who of ['pm', 'consultant', 'contractor', 'client']) {
      const data = await overview(who);
      expect(data.banner?.more, who).toBe(1);
      expect(data.inspections?.open, who).toBe(2);
    }
    // Closing needs every earlier open instruction followed up; this project has some from the tests above.
    const followUp = (await f.get('cow', `${P()}/site-visits/${second.body.data.id}/followup`)).body.data.rows as { instruction: { id: string } }[];
    for (const row of followUp) expect((await f.put('cow', `${P()}/site-visits/${second.body.data.id}/followup/${row.instruction.id}`, { status: 'not_started', note: 'Not seen' })).status).toBe(200);
    expect((await f.post('pm', `${P()}/site-visits/${second.body.data.id}/close`, { attendedUserIds: [f.ids['pm']] })).status).toBe(200);
    const after = await overview('pm');
    expect(after.inspections).toMatchObject({ open: 1 });
    expect(after.inspections?.lastClosedAt).not.toBeNull();
    expect(after.banner).toMatchObject({ id: opened.body.data.id, more: 0 });
  });

  it('gives the administrator, who has no work screens, no work figures', async () => {
    const data = await overview('ict');
    expect(data).toMatchObject({ view: 'other', waiting: null, instructions: null, banner: null });
  });
});
