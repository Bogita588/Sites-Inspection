import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { guestPageCodes, guestPages } from '../../src/database/schema/guest-pages.js';
import { instructions, suggestions } from '../../src/database/schema/site-operations.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { createFakeStorage } from '../setup/fake-storage.js';
import { CSRF, buildFixture, type Fixture } from '../setup/fixture.js';

// The code email goes through the real route; here it is caught instead of sent.
const mail = vi.hoisted(() => ({ sent: [] as { to: string; text: string }[] }));
vi.mock('../../src/infrastructure/email/index.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getEmailSender: () => ({ mode: 'mailgun', send: async (email: { to: string; text: string }) => { mail.sent.push(email); return { kind: 'sent', messageId: '<code>' }; } }),
}));

let f: Fixture;
let visitId: string;
const P = () => `/projects/${f.projectId}`;
const guest = (method: 'get' | 'post', url: string, body: object = {}, pass?: string) => {
  const r = request(f.app)[method](`/api/v1${url}`).set(CSRF);
  return method === 'get' ? r : (pass ? r.set('x-link-pass', pass) : r).send(body);
};
const codeIn = (text: string) => /is (\d{6})\./.exec(text)?.[1] ?? null;

/** The whole confirmation: ask for a code, read it from the email, send it back. Returns the pass. */
async function confirmed(token: string): Promise<string> {
  mail.sent.length = 0;
  expect((await guest('post', `/guest/${token}/code`)).status).toBe(202);
  const verified = await guest('post', `/guest/${token}/verify`, { code: codeIn(mail.sent.at(-1)!.text)! });
  expect(verified.status).toBe(200);
  return verified.body.data.pass as string;
}
/** The project manager makes a page for someone on the project; returns its token and id. */
async function makePage(who: string) {
  const made = await f.post('pm', `${P()}/site-visits/${visitId}/guest-pages`, { recipientUserId: f.ids[who] });
  expect(made.status).toBe(201);
  return { token: made.body.data.token as string, id: made.body.data.id as string };
}
async function issueInstruction(title: string) {
  const id = (await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title, body: 'Do the work.', siteVisitId: visitId })).body.data.id as string;
  expect((await f.post('consultant', `${P()}/instructions/${id}/transitions`, { to: 'issued' })).status).toBe(200);
  return id;
}

beforeAll(async () => {
  overrideStorage(createFakeStorage());
  f = await buildFixture();
  expect((await f.patch('ict', '/settings/email', { enabled: true })).status).toBe(200);
  visitId = (await f.post('pm', `${P()}/site-visits`, { purpose: 'Guest page visit' })).body.data.id as string;
});
afterAll(() => overrideStorage(null));

describe('making a guest page', () => {
  it('is done by the project manager for a contractor, client or beneficiary, lasts 60 days and never stores the link', async () => {
    const { token, id } = await makePage('contractor');
    const [row] = await db.select().from(guestPages).where(eq(guestPages.id, id));
    expect(row!.audience).toBe('contractor');
    expect(JSON.stringify(row)).not.toContain(token);
    const days = (row!.expiresAt.getTime() - row!.createdAt.getTime()) / 86_400_000;
    expect(Math.round(days)).toBe(60);
    expect((await db.select().from(auditLogs).where(and(eq(auditLogs.action, 'guest_page.created'), eq(auditLogs.entityId, visitId)))).length).toBeGreaterThan(0);
  });

  it('is refused for PLENG staff, who use the system, and for people who are not allowed to manage pages', async () => {
    expect((await f.post('pm', `${P()}/site-visits/${visitId}/guest-pages`, { recipientUserId: f.ids['consultant'] })).status).toBe(400);
    expect((await f.post('contractor', `${P()}/site-visits/${visitId}/guest-pages`, { recipientUserId: f.ids['contractor'] })).status).toBe(403);
    expect((await f.post('client', `${P()}/site-visits/${visitId}/guest-pages`, { recipientUserId: f.ids['client'] })).status).toBe(403);
  });

  it('withdraws the earlier page for the same person, so only one works at a time', async () => {
    const first = await makePage('client');
    const second = await makePage('client');
    expect((await guest('get', `/guest/${first.token}`)).body.data.state).toBe('revoked');
    expect((await guest('get', `/guest/${second.token}`)).body.data.state).toBe('valid');
  });
});

describe('opening a guest page', () => {
  it('shows the contractor the issued instructions of that inspection, not drafts, with the report-done action', async () => {
    const issued = await issueInstruction('Shown');
    const draft = (await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Hidden draft', body: 'Do the other work.', siteVisitId: visitId })).body.data.id as string;
    const { token } = await makePage('contractor');
    const view = (await guest('get', `/guest/${token}`)).body.data;
    expect(view.state).toBe('valid');

    const shown = view.instructions.find((entry: { id: string }) => entry.id === issued);
    expect(shown.actions).toContain('report_done');
    expect(view.instructions.some((entry: { id: string }) => entry.id === draft)).toBe(false);
  });

  it('says nothing about a token that is not ours', async () => {
    expect((await guest('get', `/guest/${'a'.repeat(43)}`)).body.data.state).toBe('invalid');
    expect((await guest('get', '/guest/short')).body.data.state).toBe('invalid');
  });

  it('refuses an expired page and a revoked page, and says which', async () => {
    const { token, id } = await makePage('contractor');
    await db.update(guestPages).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(guestPages.id, id));
    expect((await guest('get', `/guest/${token}`)).body.data.state).toBe('expired');
    const other = await makePage('client');
    expect((await f.post('pm', `${P()}/guest-pages/${other.id}/revoke`)).status).toBe(200);
    expect((await guest('get', `/guest/${other.token}`)).body.data.state).toBe('revoked');
  });

  it('can be extended by the project manager by another 60 days', async () => {
    const { id } = await makePage('contractor');
    const before = (await db.select().from(guestPages).where(eq(guestPages.id, id)))[0]!.expiresAt;
    expect((await f.post('pm', `${P()}/guest-pages/${id}/extend`)).status).toBe(200);
    const after = (await db.select().from(guestPages).where(eq(guestPages.id, id)))[0]!.expiresAt;
    expect(Math.round((after.getTime() - before.getTime()) / 86_400_000)).toBe(60);
  });
});

describe('acting through a guest page', () => {
  it('needs the code first: without a pass nothing can be done', async () => {
    const { token } = await makePage('contractor');
    expect((await guest('post', `/guest/${token}/actions`, { action: 'suggest', description: 'A suggestion' })).status).toBe(403);
    expect((await guest('post', `/guest/${token}/actions`, { action: 'suggest', description: 'A suggestion' }, 'not-a-pass')).status).toBe(403);
  });

  it('refuses a pass from a different page', async () => {
    const mine = await makePage('contractor');
    const theirs = await makePage('client');
    const pass = await confirmed(theirs.token);
    expect((await guest('post', `/guest/${mine.token}/actions`, { action: 'suggest', description: 'A suggestion' }, pass)).status).toBe(403);
  });

  it('lets the contractor report work done: it becomes "submitted for verification" and is not closed', async () => {
    const id = await issueInstruction('To report');
    const { token } = await makePage('contractor');
    const pass = await confirmed(token);
    const done = await guest('post', `/guest/${token}/actions`, { action: 'report_done', instructionId: id, note: 'Work finished and ready to check' }, pass);
    expect(done.status).toBe(200);
    expect((await db.select().from(instructions).where(eq(instructions.id, id)))[0]!.status).toBe('submitted_for_verification');
    // A second report on the same instruction is refused: it is no longer the contractor's to report.
    expect((await guest('post', `/guest/${token}/actions`, { action: 'report_done', instructionId: id, note: 'Again' }, pass)).status).toBe(409);
  });

  it('never lets a client or beneficiary report work done', async () => {
    const id = await issueInstruction('Not theirs');
    const { token } = await makePage('client');
    const pass = await confirmed(token);
    const refused = await guest('post', `/guest/${token}/actions`, { action: 'report_done', instructionId: id, note: 'I did it' }, pass);
    expect([403, 404, 409]).toContain(refused.status);
    expect((await db.select().from(instructions).where(eq(instructions.id, id)))[0]!.status).toBe('issued');
  });

  it('stops a revoked or expired page from acting, even with a pass', async () => {
    const { token, id } = await makePage('contractor');
    const pass = await confirmed(token);
    await db.update(guestPages).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(guestPages.id, id));
    expect((await guest('post', `/guest/${token}/actions`, { action: 'suggest', description: 'Too late' }, pass)).status).toBe(409);
  });
});

describe('suggestions sent back through a guest page', () => {
  it('are marked as coming from the page, and stay for PLENG only until the project manager decides', async () => {
    const { token } = await makePage('client');
    const pass = await confirmed(token);
    const sent = await guest('post', `/guest/${token}/actions`, { action: 'suggest', description: 'Please add a handrail' }, pass);
    expect(sent.status).toBe(200);
    const [row] = await db.select().from(suggestions).where(eq(suggestions.reference, sent.body.data.reference));
    expect(row!.visibility).toBe('internal');
    expect(row!.submittedViaPageId).not.toBeNull();
    expect(row!.siteVisitId).toBe(visitId);

    // The contractor reads the project's suggestions: they cannot see it yet. The project manager can.
    const contractor = await makePage('contractor');
    const theirs = (await guest('get', `/guest/${contractor.token}`)).body.data;
    expect(theirs.suggestions.some((entry: { id: string }) => entry.id === row!.id)).toBe(false);
    const forPm = await f.get('pm', `${P()}/suggestions?siteVisitId=${visitId}`);
    expect(forPm.body.data.some((entry: { id: string }) => entry.id === row!.id)).toBe(true);
    // The sender still sees their own.
    expect((await guest('get', `/guest/${token}`)).body.data.yourSuggestions.some((entry: { id: string }) => entry.id === row!.id)).toBe(true);

    // Once the project manager decides, it is shown to every party like any other suggestion.
    expect((await f.post('pm', `${P()}/suggestions/${row!.id}/decision`, { decision: 'accepted' })).status).toBe(200);
    expect((await db.select().from(suggestions).where(eq(suggestions.id, row!.id)))[0]!.visibility).toBe('all_parties');
    const afterwards = (await guest('get', `/guest/${contractor.token}`)).body.data;
    expect(afterwards.suggestions.some((entry: { id: string }) => entry.id === row!.id)).toBe(true);
  });

  it('can be written after the inspection is closed, because guests reply to its report', async () => {
    const closing = (await f.post('pm', `${P()}/site-visits`, { purpose: 'To close' })).body.data.id as string;
    const made = await f.post('pm', `${P()}/site-visits/${closing}/guest-pages`, { recipientUserId: f.ids['client'] });
    expect((await f.post('pm', `${P()}/site-visits/${closing}/close`, { attendees: [] })).status).toBeLessThan(500);
    const token = made.body.data.token as string;
    const pass = await confirmed(token);
    expect((await guest('post', `/guest/${token}/actions`, { action: 'suggest', description: 'After the visit' }, pass)).status).toBe(200);
  });

  it('are limited per page per day, so a leaked link cannot flood the project manager', async () => {
    const { token } = await makePage('client');
    const pass = await confirmed(token);
    let last = 200;
    for (let i = 0; i < 21 && last === 200; i++) last = (await guest('post', `/guest/${token}/actions`, { action: 'suggest', description: `Suggestion number ${i}` }, pass)).status;
    expect(last).toBe(429);
  });
});

describe('the code step', () => {
  it('locks a code after five wrong tries and stores only a hash', async () => {
    const { token } = await makePage('contractor');
    mail.sent.length = 0;
    await guest('post', `/guest/${token}/code`);
    const code = codeIn(mail.sent.at(-1)!.text)!;
    expect(JSON.stringify(await db.select().from(guestPageCodes))).not.toContain(code);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect((await guest('post', `/guest/${token}/verify`, { code: wrong })).status).toBe(400);
    expect((await guest('post', `/guest/${token}/verify`, { code })).status).toBe(400);
  });
});
