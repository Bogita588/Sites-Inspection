import { eq, and } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { accessLinkCodes, accessLinks } from '../../src/database/schema/access-links.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { notifications } from '../../src/database/schema/notifications.js';
import { instructions } from '../../src/database/schema/site-operations.js';
import { users } from '../../src/database/schema/users.js';
import { provideEmailLink } from '../../src/features/access-links/index.js';
import { deliverDue } from '../../src/features/notifications/notifications.delivery.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import type { EmailSender } from '../../src/infrastructure/email/email.types.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';
import { CSRF, buildFixture, type Fixture } from '../setup/fixture.js';

// The code email goes through the real route; here it is caught instead of sent.
const mail = vi.hoisted(() => ({ sent: [] as { to: string; text: string }[], result: { kind: 'sent', messageId: '<code>' } as { kind: string; reason?: string; messageId?: string } }));
vi.mock('../../src/infrastructure/email/index.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getEmailSender: () => ({ mode: 'mailgun', send: async (email: { to: string; text: string }) => { mail.sent.push(email); return mail.result; } }),
}));

let f: Fixture;
let storage: FakeStorage;
const BASE = 'https://app.test';
let clock = Date.now() + 3_600_000;
const tick = () => new Date((clock += 600_000));
const path = () => `/projects/${f.projectId}/instructions`;
const post = (url: string, body: object = {}, pass?: string) => {
  const r = request(f.app).post(`/api/v1${url}`).set(CSRF);
  return (pass ? r.set('x-link-pass', pass) : r).send(body);
};
const tokenIn = (text: string) => /\/l\/([A-Za-z0-9_-]{43})/.exec(text)?.[1] ?? null;
const codeIn = (text: string) => /is (\d{6})\./.exec(text)?.[1] ?? null;
const open = (token: string) => request(f.app).get(`/api/v1/links/${token}`);
const view = async (token: string) => (await open(token)).body.data;
const setStatus = (who: string, status: string) => db.update(users).set({ status }).where(eq(users.id, f.ids[who]!));

/** Issues an instruction; returns it and the link the invited contractor was emailed. */
async function issued(title: string) {
  const id = (await f.post('consultant', path(), { instructionType: 'work_sequence', dueDate: '2027-01-15', title, body: 'Do the work.' })).body.data.id as string;
  expect((await f.post('consultant', `${path()}/${id}/transitions`, { to: 'issued' })).status).toBe(200);
  const calls: { to: string; text: string }[] = [];
  const sender = { mode: 'mailgun', send: async (e: { to: string; text: string }) => { calls.push(e); return { kind: 'sent', messageId: '<n>' }; } } as unknown as EmailSender;
  await deliverDue(sender, { now: tick(), baseUrl: BASE, linkProvider: provideEmailLink });
  // Emails left over from earlier tests go out in the same pass, so the one for this instruction is found by its title.
  return { id, token: tokenIn(calls.find((c) => c.to === 'contractor@test.local' && c.text.includes(title))!.text)! };
}
/** The whole confirmation: ask for a code, read it from the email, send it back. Returns the pass. */
async function confirmed(token: string) {
  mail.sent.length = 0;
  expect((await post(`/links/${token}/code`)).status).toBe(202);
  const code = codeIn(mail.sent.at(-1)!.text)!;
  const response = await post(`/links/${token}/verify`, { code });
  expect(response.status).toBe(200);
  return response.body.data.pass as string;
}
const act = (token: string, pass: string | undefined, body: object) => post(`/links/${token}/actions`, body, pass);
const statusOf = async (id: string) => (await db.select().from(instructions).where(eq(instructions.id, id)))[0]!.status;

beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  f = await buildFixture();
  expect((await f.patch('ict', '/settings/email', { enabled: true })).status).toBe(200);
  await setStatus('contractor', 'invited');
});
afterAll(() => overrideStorage(null));

describe('acting through a link: confirming it is you', () => {
  it('emails a six-digit code to the person, hides most of their address, and never stores the code', async () => {
    const { token } = await issued('Code');
    mail.sent.length = 0;
    const response = await post(`/links/${token}/code`);
    expect(response.status).toBe(202);
    expect(response.body.data.sentTo).toBe('c***@test.local');
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.to).toBe('contractor@test.local');
    const code = codeIn(mail.sent[0]!.text)!;
    expect(code).toMatch(/^\d{6}$/);
    const stored = await db.select().from(accessLinkCodes);
    expect(JSON.stringify(stored)).not.toContain(code);
  });

  it('gives a pass for the right code, once, and not for a wrong or a used one', async () => {
    const { token } = await issued('Verify');
    mail.sent.length = 0;
    await post(`/links/${token}/code`);
    const code = codeIn(mail.sent[0]!.text)!;
    const wrong = code === '000000' ? '111111' : '000000';
    const bad = await post(`/links/${token}/verify`, { code: wrong });
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toContain('4 tries left');
    expect((await post(`/links/${token}/verify`, { code: 'abc' })).status).toBe(400);
    const good = await post(`/links/${token}/verify`, { code });
    expect(good.status).toBe(200);
    expect(good.body.data.pass).toEqual(expect.any(String));
    expect((await post(`/links/${token}/verify`, { code })).status).toBe(400);
  });

  it('locks a code after five wrong tries, even for the right code', async () => {
    const { token } = await issued('Lock');
    mail.sent.length = 0;
    await post(`/links/${token}/code`);
    const code = codeIn(mail.sent[0]!.text)!;
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect((await post(`/links/${token}/verify`, { code: wrong })).status).toBe(400);
    const after = await post(`/links/${token}/verify`, { code });
    expect(after.status).toBe(400);
    expect(after.body.error.message).toContain('Too many wrong tries');
  });

  it('refuses a code that has run out, and a fourth code within the hour', async () => {
    const { token } = await issued('Expire');
    mail.sent.length = 0;
    await post(`/links/${token}/code`);
    const code = codeIn(mail.sent[0]!.text)!;
    await db.update(accessLinkCodes).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await post(`/links/${token}/verify`, { code })).body.error.message).toContain('run out');
    expect((await post(`/links/${token}/code`)).status).toBe(202);
    expect((await post(`/links/${token}/code`)).status).toBe(202);
    const fourth = await post(`/links/${token}/code`);
    expect(fourth.status).toBe(429);
    expect(mail.sent).toHaveLength(3);
  });

  it('says the same for a token that is not ours, and sends nothing', async () => {
    mail.sent.length = 0;
    const response = await post(`/links/${'x'.repeat(43)}/code`);
    expect(response.status).toBe(202);
    expect(response.body.data.sentTo).toBe('your email address');
    expect(mail.sent).toHaveLength(0);
    expect((await post(`/links/${'x'.repeat(43)}/verify`, { code: '123456' })).status).toBe(409);
  });

  it('says so when email is switched off, or the code email could not be sent', async () => {
    const { token } = await issued('Off');
    expect((await f.patch('ict', '/settings/email', { enabled: false })).status).toBe(200);
    expect((await post(`/links/${token}/code`)).status).toBe(409);
    expect((await f.patch('ict', '/settings/email', { enabled: true })).status).toBe(200);
    mail.result = { kind: 'failed', reason: 'down' };
    const failed = await post(`/links/${token}/code`);
    mail.result = { kind: 'sent', messageId: '<code>' };
    expect(failed.status).toBe(409);
    expect(failed.body.error.message).toContain('could not send the code');
  });
});

describe('acting through a link: the actions', () => {
  it('needs the code first: no pass, a made-up pass, or another link\'s pass is refused', async () => {
    const one = await issued('Pass one');
    const two = await issued('Pass two');
    const passTwo = await confirmed(two.token);
    expect((await act(one.token, undefined, { action: 'acknowledge' })).status).toBe(403);
    expect((await act(one.token, 'garbage.pass', { action: 'acknowledge' })).status).toBe(403);
    expect((await act(one.token, passTwo, { action: 'acknowledge' })).status).toBe(403);
    expect(await statusOf(one.id)).toBe('issued');
  });

  it('offers what the state and role allow, and acknowledging works exactly as in the app', async () => {
    const { id, token } = await issued('Acknowledge');
    const before = await view(token);
    expect(before.actions).toEqual({ available: ['acknowledge', 'ask_question', 'respond'], blockedReason: null });
    expect(before.acknowledgedBy).toBeNull();
    const pass = await confirmed(token);
    expect((await act(token, pass, { action: 'acknowledge' })).status).toBe(200);
    expect(await statusOf(id)).toBe('acknowledged');
    // The issuer and the project manager are told, as when the contractor acknowledges in the app.
    const told = (await db.select().from(notifications).where(eq(notifications.entityId, id))).filter((n) => n.event === 'instruction.acknowledged').map((n) => n.userId);
    expect(told).toEqual(expect.arrayContaining([f.ids['consultant'], f.ids['pm']]));
    // The audit entry says how it was done.
    const entry = (await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, id), eq(auditLogs.action, 'instruction.acknowledged'))))[0]!;
    expect(entry.metadata).toEqual({ channel: 'email_link' });
    expect(entry.actorUserId).toBe(f.ids['contractor']);
    const after = await view(token);
    expect(after.acknowledgedBy).toMatchObject({ name: expect.any(String) });
    expect(after.actions.available).toEqual(['start_work', 'ask_question', 'respond']);
    // A second acknowledgement is refused, as in the app.
    expect((await act(token, pass, { action: 'acknowledge' })).status).toBe(409);
    // The history for the app marks it too.
    const history = (await f.get('pm', `${path()}/${id}/history`)).body.data as { to: string; via: string | null }[];
    expect(history.find((h) => h.to === 'acknowledged')?.via).toBe('email_link');
  });

  it('takes a question, tells the issuer and project manager, and shows it in the conversation; a progress response tells no one', async () => {
    const { id, token } = await issued('Question');
    const pass = await confirmed(token);
    expect((await act(token, pass, { action: 'ask_question', text: '' })).status).toBe(400);
    expect((await act(token, pass, { action: 'ask_question', text: 'Which window is W3?' })).status).toBe(200);
    expect((await act(token, pass, { action: 'respond', text: 'Starting on Monday.' })).status).toBe(200);
    const asked = (await db.select().from(notifications).where(eq(notifications.entityId, id))).filter((n) => n.event === 'instruction.clarification_requested');
    expect(asked.length).toBeGreaterThan(0);
    const talk = (await view(token)).conversation;
    expect(talk.map((t: { kind: string; body: string; fromYou: boolean }) => [t.kind, t.body, t.fromYou])).toEqual([
      ['clarification_request', 'Which window is W3?', true],
      ['response', 'Starting on Monday.', true],
    ]);
  });

  it('carries the work through: start, add photos, send for verification, then no more changes', async () => {
    const { id, token } = await issued('Whole job');
    const pass = await confirmed(token);
    expect((await act(token, pass, { action: 'submit_work' })).status).toBe(409);
    expect((await act(token, pass, { action: 'acknowledge' })).status).toBe(200);
    expect((await act(token, pass, { action: 'start_work' })).status).toBe(200);
    expect((await view(token)).actions.available).toEqual(['submit_work', 'ask_question', 'respond']);

    const register = await post(`/links/${token}/files`, { entityType: 'instruction', entityId: id, filename: 'done.jpg', mimeType: 'image/jpeg', sizeBytes: 3000 }, pass);
    expect(register.status).toBe(201);
    const fileId = register.body.data.attachment.id as string;
    const [row] = await db.select().from(attachments).where(eq(attachments.id, fileId));
    storage.simulateUpload(row!.storageKey, 3000);
    expect((await post(`/links/${token}/files/${fileId}/confirm`, {}, pass)).status).toBe(200);
    // Not for another record, and not without the pass.
    expect((await post(`/links/${token}/files`, { entityType: 'instruction', entityId: f.projectId, filename: 'x.jpg', mimeType: 'image/jpeg', sizeBytes: 100 }, pass)).status).toBe(400);
    expect((await post(`/links/${token}/files`, { entityType: 'instruction', entityId: id, filename: 'x.jpg', mimeType: 'image/jpeg', sizeBytes: 100 })).status).toBe(403);
    const attached = (await view(token)).files as { filename: string }[];
    expect(attached.map((a) => a.filename)).toContain('done.jpg');
    const upload = (await db.select().from(auditLogs).where(eq(auditLogs.action, 'attachment.uploaded'))).find((a) => a.entityId === fileId);
    expect(upload?.metadata).toEqual({ channel: 'email_link' });

    expect((await act(token, pass, { action: 'submit_work', note: 'All done, see photos.' })).status).toBe(200);
    expect(await statusOf(id)).toBe('submitted_for_verification');
    expect((await view(token)).actions.available).toEqual(['ask_question', 'respond']);
  });
});

describe('acting through a link: when it must not work', () => {
  it('refuses every action on a closed instruction, and says why', async () => {
    const { id, token } = await issued('Closed');
    const pass = await confirmed(token);
    await db.update(instructions).set({ status: 'completed' }).where(eq(instructions.id, id));
    const page = await view(token);
    expect(page.actions).toEqual({ available: [], blockedReason: expect.stringContaining('closed') });
    expect((await act(token, pass, { action: 'respond', text: 'Hello' })).status).toBe(409);
    expect((await post(`/links/${token}/code`)).status).toBe(409);
  });

  it('refuses actions on a link older than 90 days, but it still opens for reading', async () => {
    const { token } = await issued('Old');
    const pass = await confirmed(token);
    await db.update(accessLinks).set({ createdAt: new Date(Date.now() - 91 * 86_400_000) });
    const page = await view(token);
    expect(page.state).toBe('valid');
    expect(page.actions.available).toEqual([]);
    expect(page.actions.blockedReason).toContain('90 days');
    expect((await act(token, pass, { action: 'respond', text: 'Hello' })).status).toBe(409);
  });

  it('refuses actions on a withdrawn link, and for a person who has been disabled', async () => {
    const { id, token } = await issued('Withdrawn');
    const pass = await confirmed(token);
    expect((await f.post('pm', `${path()}/${id}/links/${f.ids['contractor']}/revoke`)).status).toBe(200);
    expect((await act(token, pass, { action: 'respond', text: 'Hello' })).status).toBe(409);

    const other = await issued('Disabled');
    const otherPass = await confirmed(other.token);
    await setStatus('contractor', 'disabled');
    expect((await act(other.token, otherPass, { action: 'respond', text: 'Hello' })).status).toBe(409);
    await setStatus('contractor', 'invited');
  });

  it('gives a client representative no buttons, and refuses them if tried', async () => {
    const id = (await f.post('consultant', path(), { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'For the client', body: 'Read only.' })).body.data.id as string;
    await f.post('consultant', `${path()}/${id}/transitions`, { to: 'issued' });
    await db.update(instructions).set({ visibility: 'all_parties' }).where(eq(instructions.id, id));
    await setStatus('client', 'invited');
    const token = (await provideEmailLink({ deliveryId: crypto.randomUUID(), userId: f.ids['client']!, userStatus: 'invited', roleKey: 'client_representative', projectId: f.projectId, entityType: 'instruction', entityId: id }))!;
    const page = await view(token);
    expect(page.state).toBe('valid');
    expect(page.actions.available).toEqual([]);
    const pass = await confirmed(token);
    expect((await act(token, pass, { action: 'acknowledge' })).status).toBe(403);
    expect((await act(token, pass, { action: 'respond', text: 'Hello' })).status).toBe(403);
    await setStatus('client', 'active');
  });
});
