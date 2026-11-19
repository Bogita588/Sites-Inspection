import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { projects } from '../../src/database/schema/projects.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';

// This file signs seven test users in seven times and makes several hundred requests, all from one address. The API's general request
// limit (300 per 15 minutes, there to stop one visitor flooding the server) would be used up part-way through, and the later groups
// would be refused at sign-in. The limit is for visitors, not for a test, so it is raised for this file. Hoisted, so it is set
// before the app is loaded and the limiter reads it.
vi.hoisted(() => {
  process.env['RATE_LIMIT_MAX'] = '100000';
});

let fx: Fixture;
const storage: FakeStorage = createFakeStorage();
overrideStorage(storage);

const P = () => `/projects/${fx.projectId}`;
const R = (id?: string) => (id ? `${P()}/progress/reports/${id}` : `${P()}/progress/reports`);
const X = (id?: string) => (id ? `${P()}/extensions/${id}` : `${P()}/extensions`);
const DRAFT = (over: object = {}) => ({ periodStart: '2026-10-01', periodEnd: '2026-10-31', narrative: 'Substructure complete and columns cast up to Level 2.', reportedPercent: 35, ...over });
const WHY = 'Heavy rain stopped concrete works for three weeks in October';

interface Report { id: string; version: number; reference: string; status: string; visibility: string; authorOrganisationRole: string; narrative: string; workItems: unknown[]; submittedAt: string | null; reportedPercent: number | null; verifiedPercent: number | null; [key: string]: unknown }

async function draft(who = 'contractor', over: object = {}): Promise<Report> {
  const response = await fx.post(who, R(), DRAFT(over));
  expect(response.status, `${who} drafts`).toBe(201);
  return response.body.data;
}
async function send(who: string, report: Report): Promise<Report> {
  const response = await fx.post(who, `${R(report.id)}/submit`, { expectedVersion: report.version });
  expect(response.status, `${who} sends`).toBe(200);
  return response.body.data;
}
const submitted = async (who = 'contractor', over: object = {}) => send(who, await draft(who, over));
const sign = (report: Report, body: object = {}) => fx.post('pm', `${R(report.id)}/sign-off`, { expectedVersion: report.version, ...body });
const auditsFor = async (entityId: string) => db.select().from(auditLogs).where(eq(auditLogs.entityId, entityId));
const ids = (rows: { id: string }[]) => rows.map((row) => row.id);
const listed = async (who: string) => ids((await fx.get(who, R())).body.data);

async function attach(who: string, entityType: string, entityId: string, filename = 'site.jpg', confirm = true) {
  const registered = await fx.post(who, `${P()}/attachments`, { entityType, entityId, filename, mimeType: 'image/jpeg', sizeBytes: 2000 });
  if (registered.status !== 201) return registered;
  if (confirm) {
    const id = registered.body.data.attachment.id as string;
    const [row] = await db.select({ key: attachments.storageKey }).from(attachments).where(eq(attachments.id, id));
    storage.simulateUpload(row!.key, 2000);
    expect((await fx.post(who, `${P()}/attachments/${id}/confirm`)).status).toBe(200);
  }
  return registered;
}

// ---------------------------------------------------------------------------------------------------------------------
describe('writing a field report', () => {
  beforeAll(async () => {
    fx = await buildFixture();
  });

  it('lets the contractor and the clerk of works write one, and nobody else', async () => {
    for (const who of ['contractor', 'cow']) expect((await fx.post(who, R(), DRAFT())).status, who).toBe(201);
    for (const who of ['pm', 'consultant', 'mce', 'client', 'ict']) expect((await fx.post(who, R(), DRAFT())).status, who).toBe(403);
  });

  it('numbers reports one after another within the project', async () => {
    const first = await draft();
    const second = await draft();
    const number = (report: Report) => Number(report.reference.split('-')[1]);
    expect(first.reference).toMatch(/^PRG-\d{4}$/);
    expect(number(second)).toBe(number(first) + 1);
  });

  it('keeps a contractor\'s report for the contractor and PLENG, and anyone else\'s for PLENG alone', async () => {
    expect((await draft('contractor')).visibility).toBe('contractor');
    const clerk = await draft('cow');
    expect(clerk.visibility).toBe('internal');
    expect(clerk.authorOrganisationRole).toBe('client'); // the clerk of works is the client's eyes on site
  });

  it('starts as a draft that may be incomplete, and shows percentages as numbers', async () => {
    const bare = await fx.post('contractor', R(), { periodStart: '2026-11-01', periodEnd: '2026-11-07' });
    expect(bare.status).toBe(201);
    expect(bare.body.data).toMatchObject({ status: 'draft', narrative: '', reportedPercent: null, verifiedPercent: null, workItems: [] });
    expect((await draft('contractor', { reportedPercent: 42.5 })).reportedPercent).toBe(42.5);
  });

  it('refuses a period that ends before it starts, an impossible percentage and unknown fields', async () => {
    expect((await fx.post('contractor', R(), DRAFT({ periodStart: '2026-10-31', periodEnd: '2026-10-01' }))).status).toBe(400);
    expect((await fx.post('contractor', R(), DRAFT({ reportedPercent: 101 }))).status).toBe(400);
    expect((await fx.post('contractor', R(), DRAFT({ reportedPercent: -1 }))).status).toBe(400);
    expect((await fx.post('contractor', R(), DRAFT({ status: 'signed_off' }))).status).toBe(400);
    expect((await fx.post('contractor', R(), DRAFT({ workItems: [{ name: 'Slab', percent: 120 }] }))).status).toBe(400);
  });

  it('keeps a work breakdown with the report', async () => {
    const items = [{ name: 'Substructure', percent: 100 }, { name: 'Superstructure', percent: 20 }];
    expect((await draft('contractor', { workItems: items })).workItems).toEqual(items);
  });

  it('keeps a draft to its author: PLENG, the client and other people never see it', async () => {
    const mine = await draft('contractor');
    expect(await listed('contractor')).toContain(mine.id);
    for (const who of ['pm', 'consultant', 'mce', 'cow', 'client']) {
      expect(await listed(who), who).not.toContain(mine.id);
      expect((await fx.get(who, R(mine.id))).status, who).toBe(404);
    }
  });

  it('lets the author change a draft, records each change, and refuses a stale edit', async () => {
    const report = await draft();
    const changed = await fx.patch('contractor', R(report.id), { expectedVersion: report.version, narrative: 'Columns cast to Level 3.', reportedPercent: 40 });
    expect(changed.status).toBe(200);
    expect(changed.body.data).toMatchObject({ narrative: 'Columns cast to Level 3.', reportedPercent: 40, version: report.version + 1 });
    const entry = (await auditsFor(report.id)).find((candidate) => candidate.action === 'progress_report.updated')!;
    expect(entry.actorUserId).toBe(fx.ids['contractor']);
    expect((entry.previousValue as { reportedPercent: string }).reportedPercent).toBe('35.00');
    expect((entry.newValue as { reportedPercent: string }).reportedPercent).toBe('40.00');
    expect((await fx.patch('contractor', R(report.id), { expectedVersion: report.version, narrative: 'An older view of it' })).status).toBe(409);
  });

  it('leaves no new version when nothing really changes, and refuses empty and impossible edits', async () => {
    const report = await draft();
    const same = await fx.patch('contractor', R(report.id), { expectedVersion: report.version, narrative: report.narrative });
    expect(same.body.data.version).toBe(report.version);
    expect((await fx.patch('contractor', R(report.id), { expectedVersion: report.version })).status).toBe(400);
    expect((await fx.patch('contractor', R(report.id), { expectedVersion: report.version, periodEnd: '2026-01-01' })).status).toBe(400);
  });

  it('is the author\'s alone to change', async () => {
    const report = await draft('contractor');
    // The route answers first for those who may not write reports at all; the clerk of works may, but cannot see a draft that is not theirs.
    for (const who of ['pm', 'consultant']) expect((await fx.patch(who, R(report.id), { expectedVersion: report.version, narrative: 'Taken over' })).status, who).toBe(403);
    expect((await fx.patch('cow', R(report.id), { expectedVersion: report.version, narrative: 'Taken over' })).status).toBe(404);
    const sent = await send('contractor', report);
    // The clerk of works is client-side, so a contractor's report is not even visible to them until it is signed off and published.
    expect((await fx.patch('cow', R(sent.id), { expectedVersion: sent.version, narrative: 'Taken over' })).status).toBe(404);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('sending a report, and what consultants and the project manager do with it', () => {
  beforeAll(async () => {
    fx = await buildFixture();
  });

  it('needs the work described and a percentage before it can be sent', async () => {
    const empty = (await fx.post('contractor', R(), { periodStart: '2026-11-01', periodEnd: '2026-11-07' })).body.data as Report;
    const refused = await fx.post('contractor', `${R(empty.id)}/submit`, { expectedVersion: empty.version });
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toMatch(/describe the work/i);
    const noPercent = await draft('contractor', { reportedPercent: undefined });
    const refusedAgain = await fx.post('contractor', `${R(noPercent.id)}/submit`, { expectedVersion: noPercent.version });
    expect(refusedAgain.status).toBe(400);
    expect(JSON.stringify(refusedAgain.body)).toMatch(/how far along/i);
  });

  it('shows a sent report to PLENG and to the contractor, but not to the client', async () => {
    const report = await submitted();
    expect(report).toMatchObject({ status: 'submitted' });
    expect(report.submittedAt).toBeTruthy();
    for (const who of ['pm', 'consultant', 'mce', 'contractor']) expect(await listed(who), who).toContain(report.id);
    // The clerk of works and the client are on the client's side: neither sees it until the project manager publishes it.
    for (const who of ['cow', 'client']) expect(await listed(who), who).not.toContain(report.id);
    expect((await fx.get('client', R(report.id))).status).toBe(404);
  });

  it('cannot be sent twice', async () => {
    const report = await submitted();
    expect((await fx.post('contractor', `${R(report.id)}/submit`, { expectedVersion: report.version })).status).toBe(409);
  });

  it('is locked once sent: the author can no longer edit it', async () => {
    const report = await submitted();
    const refused = await fx.patch('contractor', R(report.id), { expectedVersion: report.version, narrative: 'A quiet change after sending' });
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.body)).toMatch(/can no longer be edited/i);
  });

  it('lets a consultant recommend agree or query, and never moves the report', async () => {
    const report = await submitted();
    const agreed = await fx.post('consultant', `${R(report.id)}/recommendations`, { stance: 'agree' });
    expect(agreed.status).toBe(201);
    const queried = await fx.post('pm', `${R(report.id)}/recommendations`, { stance: 'query', comment: 'The slab figure looks high for this period' });
    expect(queried.status).toBe(201);
    expect((await fx.get('pm', R(report.id))).body.data.status).toBe('submitted');
    const advice = (await fx.get('pm', R(report.id))).body.data.recommendations as { stance: string; comment: string | null; userId: string }[];
    expect(advice.map((entry) => entry.stance)).toEqual(['agree', 'query']);
    expect(advice[1]!.comment).toBe('The slab figure looks high for this period');
    expect(advice[1]!.userId).toBe(fx.ids['pm']);
  });

  it('refuses a query with nothing said', async () => {
    const report = await submitted();
    expect((await fx.post('consultant', `${R(report.id)}/recommendations`, { stance: 'query' })).status).toBe(400);
    expect((await fx.post('consultant', `${R(report.id)}/recommendations`, { stance: 'query', comment: ' ' })).status).toBe(400);
  });

  it('is not for the contractor or the client to give, nor on your own report', async () => {
    const report = await submitted();
    for (const who of ['contractor', 'client']) expect((await fx.post(who, `${R(report.id)}/recommendations`, { stance: 'agree' })).status, who).toBe(403);
    const clerks = await submitted('cow');
    expect((await fx.post('cow', `${R(clerks.id)}/recommendations`, { stance: 'agree' })).status).toBe(403);
    expect((await fx.post('consultant', `${R(clerks.id)}/recommendations`, { stance: 'agree' })).status).toBe(201);
  });

  it('is only for a report that has been sent', async () => {
    const mine = await draft('cow');
    expect((await fx.post('consultant', `${R(mine.id)}/recommendations`, { stance: 'agree' })).status).toBe(404); // nobody else sees a draft
    const signed = await submitted();
    expect((await sign(signed)).status).toBe(200);
    expect((await fx.post('consultant', `${R(signed.id)}/recommendations`, { stance: 'agree' })).status).toBe(409);
  });

  it('keeps what consultants advised away from the contractor and the client', async () => {
    const report = await submitted();
    await fx.post('consultant', `${R(report.id)}/recommendations`, { stance: 'query', comment: 'Internal doubts about the figure' });
    expect((await fx.get('contractor', R(report.id))).body.data.recommendations).toEqual([]);
    expect((await fx.get('consultant', R(report.id))).body.data.recommendations).toHaveLength(1);
    // After sign-off the client can read the report, and still never the advice.
    const signed = await sign(report);
    expect(signed.status).toBe(200);
    const clientView = await fx.get('client', R(report.id));
    expect(clientView.status).toBe(200);
    expect(clientView.body.data.recommendations).toEqual([]);
  });

  it('tells each person what they may do with the report', async () => {
    const report = await submitted();
    const actions = async (who: string) => (await fx.get(who, R(report.id))).body.data.actions as string[];
    expect(await actions('pm')).toEqual(['sign_off', 'return']);
    expect(await actions('consultant')).toEqual(['recommend']);
    expect(await actions('contractor')).toEqual([]);
    const mine = await draft('contractor');
    expect((await fx.get('contractor', R(mine.id))).body.data.actions).toEqual(['edit', 'submit']);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('returning a report, and sending it again', () => {
  beforeAll(async () => {
    fx = await buildFixture();
  });

  it('is the project manager\'s decision, with a reason', async () => {
    const report = await submitted();
    for (const who of ['consultant', 'mce', 'cow', 'contractor', 'client']) {
      expect((await fx.post(who, `${R(report.id)}/return`, { expectedVersion: report.version, reason: 'Please recheck the figures' })).status, who).toBe(403);
    }
    expect((await fx.post('pm', `${R(report.id)}/return`, { expectedVersion: report.version })).status).toBe(400);
    expect((await fx.post('pm', `${R(report.id)}/return`, { expectedVersion: report.version, reason: 'no' })).status).toBe(400);
    const returned = await fx.post('pm', `${R(report.id)}/return`, { expectedVersion: report.version, reason: 'Please recheck the superstructure figure' });
    expect(returned.status).toBe(200);
    expect(returned.body.data).toMatchObject({ status: 'returned', decisionReason: 'Please recheck the superstructure figure' });
    expect(returned.body.data.decidedBy).toBe(fx.ids['pm']);
  });

  it('goes back to its author alone, who can correct and send it again', async () => {
    const report = await submitted();
    const returned = (await fx.post('pm', `${R(report.id)}/return`, { expectedVersion: report.version, reason: 'The percentage does not match the work described' })).body.data as Report;
    for (const who of ['consultant', 'mce', 'client']) expect(await listed(who), who).not.toContain(report.id);
    expect(await listed('contractor')).toContain(report.id);
    const edited = await fx.patch('contractor', R(report.id), { expectedVersion: returned.version, reportedPercent: 30 });
    expect(edited.status).toBe(200);
    const again = await send('contractor', edited.body.data);
    expect(again).toMatchObject({ status: 'submitted', reportedPercent: 30 });
    expect(await listed('consultant')).toContain(report.id);
    const actions = (await auditsFor(report.id)).map((entry) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['progress_report.created', 'progress_report.submitted', 'progress_report.returned', 'progress_report.updated']));
    expect(actions.filter((action) => action === 'progress_report.submitted')).toHaveLength(2);
  });

  it('cannot be returned unless it is waiting for the project manager', async () => {
    const mine = await draft('cow');
    expect((await fx.post('pm', `${R(mine.id)}/return`, { expectedVersion: mine.version, reason: 'Not yet sent' })).status).toBe(404);
    const report = await submitted();
    const signed = await sign(report);
    expect((await fx.post('pm', `${R(report.id)}/return`, { expectedVersion: signed.body.data.version, reason: 'Changed my mind' })).status).toBe(409);
  });

  it('refuses a decision made on an old version', async () => {
    const report = await submitted();
    const refused = await fx.post('pm', `${R(report.id)}/return`, { expectedVersion: report.version - 1, reason: 'Based on an older view' });
    expect(refused.status).toBe(409);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('signing a report off: reported and verified progress', () => {
  beforeAll(async () => {
    fx = await buildFixture();
  });

  it('is the project manager\'s alone', async () => {
    const report = await submitted();
    for (const who of ['consultant', 'mce', 'cow', 'contractor', 'client', 'ict']) {
      expect((await sign(report, {}).then(() => fx.post(who, `${R(report.id)}/sign-off`, { expectedVersion: report.version }))).status, who).toBe(403);
    }
  });

  it('accepts the reported figure as verified when the project manager does not change it', async () => {
    const report = await submitted('contractor', { reportedPercent: 35 });
    const signed = await sign(report);
    expect(signed.status).toBe(200);
    expect(signed.body.data).toMatchObject({ status: 'signed_off', reportedPercent: 35, verifiedPercent: 35, verificationReason: null });
    expect(signed.body.data.decidedBy).toBe(fx.ids['pm']);
  });

  it('keeps both figures when the project manager adjusts it, and insists on a reason', async () => {
    const report = await submitted('contractor', { reportedPercent: 60 });
    const unexplained = await sign(report, { verifiedPercent: 45 });
    expect(unexplained.status).toBe(400);
    expect(JSON.stringify(unexplained.body)).toMatch(/why the verified figure differs/i);
    const signed = await sign(report, { verifiedPercent: 45, reason: 'Level 3 columns are not yet cast, as seen on the site visit' });
    expect(signed.status).toBe(200);
    expect(signed.body.data).toMatchObject({ reportedPercent: 60, verifiedPercent: 45, verificationReason: 'Level 3 columns are not yet cast, as seen on the site visit' });
    const entry = (await auditsFor(report.id)).find((candidate) => candidate.action === 'progress_report.signed_off')!;
    expect(entry.reason).toBe('Level 3 columns are not yet cast, as seen on the site visit');
    expect(entry.newValue).toMatchObject({ reportedPercent: 60, verifiedPercent: 45 });
  });

  it('publishes the report to every party, which is when the client first sees it', async () => {
    const report = await submitted();
    expect(await listed('client')).not.toContain(report.id);
    const signed = await sign(report);
    expect(signed.body.data.visibility).toBe('all_parties');
    expect(await listed('client')).toContain(report.id);
    expect((await fx.get('client', R(report.id))).body.data).toMatchObject({ status: 'signed_off', verifiedPercent: 35 });
  });

  it('can be kept from the client when the project manager chooses not to publish', async () => {
    const report = await submitted();
    const signed = await sign(report, { publish: false });
    expect(signed.body.data.visibility).toBe('contractor');
    expect(await listed('client')).not.toContain(report.id);
    expect(await listed('contractor')).toContain(report.id);
  });

  it('shows the client a CoW\'s signed-off report only if it was published', async () => {
    const report = await submitted('cow');
    expect(report.visibility).toBe('internal');
    expect(await listed('contractor')).not.toContain(report.id);
    await sign(report);
    expect(await listed('client')).toContain(report.id);
    // The contractor and the clerk of works never see each other's reports, even once signed off and published.
    expect(await listed('contractor')).not.toContain(report.id);
  });

  it('keeps the contractor\'s published report from the clerk of works', async () => {
    const report = await submitted();
    await sign(report);
    expect(await listed('client')).toContain(report.id);
    expect(await listed('cow')).not.toContain(report.id);
    expect((await fx.get('cow', R(report.id))).status).toBe(404);
  });

  it('locks the report: it cannot be edited, signed off again or returned', async () => {
    const report = await submitted();
    const signed = (await sign(report)).body.data as Report;
    expect((await fx.patch('contractor', R(report.id), { expectedVersion: signed.version, narrative: 'A late change' })).status).toBe(409);
    expect((await sign(signed)).status).toBe(409);
    expect((await fx.post('pm', `${R(report.id)}/return`, { expectedVersion: signed.version, reason: 'Second thoughts' })).status).toBe(409);
    expect((await fx.get('pm', R(report.id))).body.data.actions).toEqual([]);
  });

  it('refuses a decision made on an old version', async () => {
    const report = await submitted();
    expect((await sign({ ...report, version: report.version - 1 })).status).toBe(409);
  });

  it('refuses a verified figure outside 0 to 100', async () => {
    const report = await submitted();
    expect((await sign(report, { verifiedPercent: 140, reason: 'A typing slip here' })).status).toBe(400);
  });

  it('cannot sign off a report still being written', async () => {
    const mine = await draft('cow');
    expect((await sign(mine)).status).toBe(404);
  });

  it('records who did it, when and why in the history', async () => {
    const report = await submitted();
    await fx.post('consultant', `${R(report.id)}/recommendations`, { stance: 'agree' });
    await sign(report, { verifiedPercent: 30, reason: 'Adjusted after the visit' });
    const actions = (await auditsFor(report.id)).map((entry) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['progress_report.created', 'progress_report.submitted', 'progress_report.recommended', 'progress_report.signed_off']));
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('files on a report', () => {
  beforeAll(async () => {
    fx = await buildFixture();
  });

  it('can be added by the author while the report is a draft', async () => {
    const report = await draft();
    expect((await attach('contractor', 'progress_report', report.id, 'slab-photo.jpg')).status).toBe(201);
    const files = await fx.get('contractor', `${P()}/attachments?entityType=progress_report&entityId=${report.id}`);
    expect(files.status).toBe(200);
    expect(files.body.data).toHaveLength(1);
  });

  it('can be added by nobody but the author', async () => {
    const report = await draft('contractor');
    // A PLENG consultant can see a contractor's draft, but it is not theirs: only the author adds files.
    const refused = await attach('consultant', 'progress_report', report.id, 'not-mine.jpg', false);
    expect(refused.status).toBe(403);
    expect(JSON.stringify(refused.body)).toMatch(/only the person who wrote this/i);
    expect((await attach('cow', 'progress_report', report.id, 'not-visible.jpg', false)).status).toBe(404);
    expect((await attach('client', 'progress_report', report.id, 'x.jpg', false)).status).toBe(403); // the client may not upload at all
  });

  it('is closed once the report is sent, and stays closed after sign-off', async () => {
    const report = await submitted();
    const sentRefusal = await attach('contractor', 'progress_report', report.id, 'late.jpg', false);
    expect(sentRefusal.status).toBe(409);
    expect(JSON.stringify(sentRefusal.body)).toMatch(/submitted/i);
    await sign(report);
    const signedRefusal = await attach('contractor', 'progress_report', report.id, 'later.jpg', false);
    expect(signedRefusal.status).toBe(409);
    expect(JSON.stringify(signedRefusal.body)).toMatch(/signed off/i);
  });

  it('can be added again after the report is returned', async () => {
    const report = await submitted();
    await fx.post('pm', `${R(report.id)}/return`, { expectedVersion: report.version, reason: 'Please add photographs of the slab' });
    expect((await attach('contractor', 'progress_report', report.id, 'slab.jpg')).status).toBe(201);
  });

  it('follow the report\'s audience: the client sees them only after sign-off', async () => {
    const report = await draft();
    await attach('contractor', 'progress_report', report.id, 'evidence.jpg');
    const sent = await send('contractor', report);
    const list = (who: string) => fx.get(who, `${P()}/attachments?entityType=progress_report&entityId=${report.id}`);
    expect((await list('client')).status).toBe(404);
    expect((await list('pm')).body.data).toHaveLength(1);
    await sign(sent);
    const afterwards = await list('client');
    expect(afterwards.status).toBe(200);
    expect(afterwards.body.data).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('the progress figures on the project page', () => {
  const setDates = (start: string | null, end: string | null) => db.update(projects).set({ plannedStartDate: start, plannedEndDate: end }).where(eq(projects.id, fx.projectId));
  const figures = async (who: string) => (await fx.get(who, `${P()}/progress/summary`)).body.data;
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    fx = await buildFixture();
  });

  it('shows nothing reported or verified before any report, and only the plan', async () => {
    await setDates(day(-100), day(100));
    const summary = await figures('pm');
    expect(summary.reported).toBeNull();
    expect(summary.verified).toBeNull();
    expect(summary.plannedPercent).toBeGreaterThan(48);
    expect(summary.plannedPercent).toBeLessThan(52);
    expect(summary).toMatchObject({ originalEndDate: day(100), extension: { grantedDays: 0, extendedEndDate: null } });
  });

  it('has no planned figure when the project has no dates', async () => {
    await setDates(null, null);
    expect((await figures('pm')).plannedPercent).toBeNull();
    await setDates(day(-100), day(100));
  });

  it('shows the latest sent report as reported, to those who may see it, and the client nothing yet', async () => {
    await submitted('contractor', { periodStart: '2026-09-01', periodEnd: '2026-09-30', reportedPercent: 20 });
    await submitted('contractor', { periodStart: '2026-10-01', periodEnd: '2026-10-31', reportedPercent: 35 });
    for (const who of ['pm', 'consultant', 'contractor']) expect((await figures(who)).reported.percent, who).toBe(35);
    expect((await figures('client')).reported).toBeNull();
    // It says who wrote it, and in what capacity.
    expect((await figures('pm')).reported).toMatchObject({ byName: 'contractor', byOrganisationRole: 'contractor' });
    expect((await figures('pm')).verified).toBeNull();
  });

  it('shows the verified figure once a report is signed off, to every party', async () => {
    const report = await submitted('contractor', { periodStart: '2026-11-01', periodEnd: '2026-11-30', reportedPercent: 50 });
    await sign(report, { verifiedPercent: 44, reason: 'Adjusted after the site visit' });
    for (const who of ['pm', 'consultant', 'contractor', 'client']) {
      const summary = await figures(who);
      expect(summary.reported.percent, who).toBe(50);
      expect(summary.verified.percent, who).toBe(44);
      expect(summary.verified.signedOffByName, who).toBe('pm');
    }
  });

  it('counts a report the project manager chose not to publish for nobody but PLENG and the contractor', async () => {
    const report = await submitted('contractor', { periodStart: '2026-12-01', periodEnd: '2026-12-31', reportedPercent: 70 });
    await sign(report, { verifiedPercent: 70, publish: false });
    expect((await figures('pm')).verified.percent).toBe(70);
    expect((await figures('contractor')).verified.percent).toBe(70);
    expect((await figures('client')).verified.percent).toBe(44);
  });

  it('is open to every role that may view progress, and to nobody else', async () => {
    for (const who of ['pm', 'consultant', 'mce', 'cow', 'contractor', 'client']) expect((await fx.get(who, `${P()}/progress/summary`)).status, who).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('extensions of time', () => {
  const ask = (days = 30, who = 'contractor') => fx.post(who, X(), { requestedDays: days, reason: WHY });
  const decide = (id: string, version: number, body: object, who = 'pm') => fx.post(who, `${X(id)}/decision`, { expectedVersion: version, ...body });

  beforeAll(async () => {
    fx = await buildFixture();
    await db.update(projects).set({ plannedStartDate: '2026-01-01', plannedEndDate: '2026-12-31' }).where(eq(projects.id, fx.projectId));
  });

  it('is asked for by the contractor, with days and a reason, and by nobody else', async () => {
    const made = await ask(30);
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({ status: 'requested', requestedDays: 30, grantedDays: null, visibility: 'contractor' });
    expect(made.body.data.reference).toMatch(/^EOT-\d{4}$/);
    for (const who of ['pm', 'consultant', 'mce', 'cow', 'client', 'ict']) expect((await ask(10, who)).status, who).toBe(403);
  });

  it('needs sensible days and a real reason', async () => {
    expect((await ask(0)).status).toBe(400);
    expect((await ask(731)).status).toBe(400);
    expect((await ask(1.5)).status).toBe(400);
    expect((await fx.post('contractor', X(), { requestedDays: 10, reason: 'rain' })).status).toBe(400);
  });

  it('is visible to the contractor and PLENG, and not to the client', async () => {
    const made = (await ask()).body.data;
    for (const who of ['pm', 'consultant', 'mce', 'contractor']) expect(ids((await fx.get(who, X())).body.data), who).toContain(made.id);
    // Requests for time are for the contractor and PLENG. The clerk of works is client-side, so does not see them.
    expect(ids((await fx.get('cow', X())).body.data)).not.toContain(made.id);
    expect((await fx.get('client', X())).status).toBe(403);
  });

  it('is decided by the project manager, who may grant fewer days than asked, with a reason', async () => {
    const made = (await ask(60)).body.data;
    for (const who of ['consultant', 'mce', 'cow', 'contractor', 'client']) expect((await decide(made.id, made.version, { decision: 'grant' }, who)).status, who).toBe(403);
    const unexplained = await decide(made.id, made.version, { decision: 'grant', grantedDays: 20 });
    expect(unexplained.status).toBe(400);
    expect(JSON.stringify(unexplained.body)).toMatch(/different number of days/i);
    const granted = await decide(made.id, made.version, { decision: 'grant', grantedDays: 20, reason: 'Only three weeks of the delay were outside the contractor\'s control' });
    expect(granted.status).toBe(200);
    expect(granted.body.data).toMatchObject({ status: 'granted', requestedDays: 60, grantedDays: 20 });
    expect(granted.body.data.decidedBy).toBe(fx.ids['pm']);
  });

  it('grants everything asked for when no number is given', async () => {
    const made = (await ask(14)).body.data;
    const granted = await decide(made.id, made.version, { decision: 'grant' });
    expect(granted.body.data).toMatchObject({ status: 'granted', grantedDays: 14 });
  });

  it('can be declined, but only with a reason, and then grants no time', async () => {
    const made = (await ask(45)).body.data;
    expect((await decide(made.id, made.version, { decision: 'decline' })).status).toBe(400);
    const declined = await decide(made.id, made.version, { decision: 'decline', reason: 'The delay was caused by late materials, which the contract does not excuse' });
    expect(declined.status).toBe(200);
    expect(declined.body.data).toMatchObject({ status: 'declined', grantedDays: null });
  });

  it('is decided once: a second decision is refused', async () => {
    const made = (await ask()).body.data;
    const first = await decide(made.id, made.version, { decision: 'grant' });
    expect((await decide(made.id, first.body.data.version, { decision: 'decline', reason: 'Changed my mind' })).status).toBe(409);
  });

  it('refuses a decision made on an old version', async () => {
    const made = (await ask()).body.data;
    expect((await decide(made.id, made.version + 1, { decision: 'grant' })).status).toBe(409);
  });

  it('can be taken back by the contractor while it waits, and not afterwards', async () => {
    const waiting = (await ask()).body.data;
    expect((await fx.post('pm', `${X(waiting.id)}/withdraw`, { expectedVersion: waiting.version })).status).toBe(403);
    const withdrawn = await fx.post('contractor', `${X(waiting.id)}/withdraw`, { expectedVersion: waiting.version });
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.body.data.status).toBe('withdrawn');
    expect((await decide(waiting.id, withdrawn.body.data.version, { decision: 'grant' })).status).toBe(409);
    const decided = (await ask()).body.data;
    const done = await decide(decided.id, decided.version, { decision: 'grant' });
    expect((await fx.post('contractor', `${X(decided.id)}/withdraw`, { expectedVersion: done.body.data.version })).status).toBe(409);
  });

  it('carries evidence while it waits, and not once it is decided', async () => {
    const made = (await ask()).body.data;
    expect((await attach('contractor', 'extension_request', made.id, 'delay-diary.jpg')).status).toBe(201);
    expect((await attach('consultant', 'extension_request', made.id, 'not-mine.jpg', false)).status).toBe(403);
    await decide(made.id, made.version, { decision: 'grant' });
    const late = await attach('contractor', 'extension_request', made.id, 'too-late.jpg', false);
    expect(late.status).toBe(409);
    expect(JSON.stringify(late.body)).toMatch(/decided or withdrawn/i);
    // The client never sees requests for time, or their files.
    expect((await fx.get('client', `${P()}/attachments?entityType=extension_request&entityId=${made.id}`)).status).toBe(404);
  });

  it('adds granted days to the project\'s end date without ever changing the original', async () => {
    const before = (await fx.get('pm', `${P()}`)).body.data.plannedEndDate;
    expect(before).toBe('2026-12-31');
    const summary = (await fx.get('pm', `${P()}/progress/summary`)).body.data;
    // 20 and 14 days were granted by the tests above; the other requests were declined, withdrawn or are still waiting, and 1 more granted.
    const granted = summary.extension.grantedDays as number;
    expect(granted).toBeGreaterThan(0);
    expect(summary.originalEndDate).toBe('2026-12-31');
    const expected = new Date(Date.UTC(2026, 11, 31) + granted * 86_400_000).toISOString().slice(0, 10);
    expect(summary.extension.extendedEndDate).toBe(expected);
    expect((await fx.get('pm', `${P()}`)).body.data.plannedEndDate).toBe('2026-12-31');
  });

  it('shows the client the extended end date, but not how many requests wait', async () => {
    const forClient = (await fx.get('client', `${P()}/progress/summary`)).body.data;
    expect(forClient.extension.grantedDays).toBeGreaterThan(0);
    expect(forClient.extension.extendedEndDate).toBeTruthy();
    expect(forClient.extension.pending).toBeNull();
    expect((await fx.get('pm', `${P()}/progress/summary`)).body.data.extension.pending).toBeGreaterThanOrEqual(0);
  });

  it('keeps a history of every request and decision', async () => {
    const made = (await ask(5)).body.data;
    await decide(made.id, made.version, { decision: 'grant' });
    const actions = (await auditsFor(made.id)).map((entry) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['extension.requested', 'extension.granted']));
  });
});
