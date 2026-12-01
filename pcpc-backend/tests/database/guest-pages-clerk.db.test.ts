import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { guestPages } from '../../src/database/schema/guest-pages.js';
import { instructions, suggestions } from '../../src/database/schema/site-operations.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';
import { CSRF, buildFixture, type Fixture } from '../setup/fixture.js';

// The code email goes through the real route; here it is caught instead of sent.
const mail = vi.hoisted(() => ({ sent: [] as { to: string; text: string }[] }));
vi.mock('../../src/infrastructure/email/index.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getEmailSender: () => ({ mode: 'mailgun', send: async (email: { to: string; text: string }) => { mail.sent.push(email); return { kind: 'sent', messageId: '<code>' }; } }),
}));

let f: Fixture;
let storage: FakeStorage;
let visitId: string;
const P = () => `/projects/${f.projectId}`;
const guest = (method: 'get' | 'post', url: string, body: object = {}, pass?: string) => {
  const r = request(f.app)[method](`/api/v1${url}`).set(CSRF);
  return method === 'get' ? r : (pass ? r.set('x-link-pass', pass) : r).send(body);
};
const codeIn = (text: string) => /is (\d{6})\./.exec(text)?.[1] ?? null;

async function confirmed(token: string): Promise<string> {
  mail.sent.length = 0;
  expect((await guest('post', `/guest/${token}/code`)).status).toBe(202);
  const verified = await guest('post', `/guest/${token}/verify`, { code: codeIn(mail.sent.at(-1)!.text)! });
  expect(verified.status).toBe(200);
  return verified.body.data.pass as string;
}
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
/** An instruction the contractor has reported done, so the clerk of works has something to check. */
async function reportedDone(title: string) {
  const id = await issueInstruction(title);
  const contractor = await makePage('contractor');
  const pass = await confirmed(contractor.token);
  expect((await guest('post', `/guest/${contractor.token}/actions`, { action: 'report_done', instructionId: id, note: 'Work finished and ready to check' }, pass)).status).toBe(200);
  return id;
}
/** The clerk adds a photo through their page: register, then (as the browser would) upload, then confirm. */
async function addPhoto(token: string, pass: string, instructionId: string) {
  const registered = await guest('post', `/guest/${token}/files`, { instructionId, filename: 'checked.jpg', mimeType: 'image/jpeg', sizeBytes: 2048 }, pass);
  if (registered.status !== 201) return registered;
  const id = registered.body.data.attachment.id as string;
  const [row] = await db.select().from(attachments).where(eq(attachments.id, id));
  storage.simulateUpload(row!.storageKey, 2048);
  return guest('post', `/guest/${token}/files/${id}/confirm`, {}, pass);
}
const statusOf = async (id: string) => (await db.select().from(instructions).where(eq(instructions.id, id)))[0]!.status;

beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  f = await buildFixture();
  expect((await f.patch('ict', '/settings/email', { enabled: true })).status).toBe(200);
  visitId = (await f.post('pm', `${P()}/site-visits`, { purpose: 'Clerk page visit' })).body.data.id as string;
});
afterAll(() => overrideStorage(null));

describe('the clerk of works page', () => {
  it('is made by the project manager for the clerk of works', async () => {
    const { id } = await makePage('cow');
    expect((await db.select().from(guestPages).where(eq(guestPages.id, id)))[0]!.audience).toBe('clerk');
  });

  it('offers verify, send back and photos only on instructions reported done', async () => {
    const waiting = await reportedDone('Waiting for the clerk');
    const open = await issueInstruction('Not reported yet');
    const view = (await guest('get', `/guest/${(await makePage('cow')).token}`)).body.data;
    const find = (id: string) => view.instructions.find((entry: { id: string }) => entry.id === id);
    expect(find(waiting).actions).toEqual(expect.arrayContaining(['verify', 'send_back', 'add_photo']));
    expect(find(open).actions).not.toContain('verify');
    expect(find(open).actions).not.toContain('report_done');
  });

  it('refuses to verify without a photo, then verifies once the clerk has added one, and records it as coming from the page', async () => {
    const id = await reportedDone('Verified by the clerk');
    const { token } = await makePage('cow');
    const pass = await confirmed(token);
    const noPhoto = await guest('post', `/guest/${token}/actions`, { action: 'verify', instructionId: id, note: 'Checked the work on site' }, pass);
    expect(noPhoto.status).toBe(400);
    expect(await statusOf(id)).toBe('submitted_for_verification');

    expect((await addPhoto(token, pass, id)).status).toBe(200);
    expect((await guest('post', `/guest/${token}/actions`, { action: 'verify', instructionId: id, note: 'Checked the work on site' }, pass)).status).toBe(200);
    expect(await statusOf(id)).toBe('site_verified');
    const trail = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, id), eq(auditLogs.action, 'instruction.site_verified')));
    expect(JSON.stringify(trail.map((entry) => entry.metadata))).toContain('guest_page');
    // The project manager's view shows it, because it is the same record.
    expect((await f.get('pm', `${P()}/instructions/${id}`)).body.data.status).toBe('site_verified');
  });

  it('sends work back with a reason, and refuses a send back without one', async () => {
    const id = await reportedDone('Sent back');
    const { token } = await makePage('cow');
    const pass = await confirmed(token);
    expect((await guest('post', `/guest/${token}/actions`, { action: 'send_back', instructionId: id, note: 'x' }, pass)).status).toBe(400);
    expect(await statusOf(id)).toBe('submitted_for_verification');
    expect((await guest('post', `/guest/${token}/actions`, { action: 'send_back', instructionId: id, note: 'The slab edge is still cracked' }, pass)).status).toBe(200);
    expect(['issued', 'acknowledged', 'in_progress']).toContain(await statusOf(id));
  });

  it('cannot verify, send back or add a photo on an instruction that was not reported done', async () => {
    const id = await issueInstruction('Not yet reported');
    const { token } = await makePage('cow');
    const pass = await confirmed(token);
    for (const action of ['verify', 'send_back']) {
      const refused = await guest('post', `/guest/${token}/actions`, { action, instructionId: id, note: 'Trying to close it' }, pass);
      expect([403, 404, 409]).toContain(refused.status);
    }
    expect(await statusOf(id)).toBe('issued');
    expect((await addPhoto(token, pass, id)).status).toBeGreaterThanOrEqual(400);
  });

  it('never lets the contractor or client verify, send back or add a photo', async () => {
    const id = await reportedDone('Not for them');
    for (const who of ['contractor', 'client']) {
      const { token } = await makePage(who);
      const pass = await confirmed(token);
      for (const action of ['verify', 'send_back']) {
        expect([403, 404, 409]).toContain((await guest('post', `/guest/${token}/actions`, { action, instructionId: id, note: 'Trying to close it' }, pass)).status);
      }
      expect((await addPhoto(token, pass, id)).status).toBeGreaterThanOrEqual(400);
    }
    expect(await statusOf(id)).toBe('submitted_for_verification');
  });

  it("cannot use another page's pass, or a withdrawn page, to add a photo or verify", async () => {
    const id = await reportedDone('Wrong pass');
    const mine = await makePage('cow');
    const other = await confirmed((await makePage('contractor')).token);
    expect((await addPhoto(mine.token, other, id)).status).toBe(403);
    const pass = await confirmed(mine.token);
    expect((await f.post('pm', `${P()}/guest-pages/${mine.id}/revoke`)).status).toBe(200);
    expect((await addPhoto(mine.token, pass, id)).status).toBe(409);
    expect((await guest('post', `/guest/${mine.token}/actions`, { action: 'verify', instructionId: id, note: 'Checked the work on site' }, pass)).status).toBe(409);
  });

  it("keeps the clerk's suggestions for PLENG only until the project manager decides", async () => {
    const { token } = await makePage('cow');
    const pass = await confirmed(token);
    const sent = await guest('post', `/guest/${token}/actions`, { action: 'suggest', description: 'Move the water tank away from the wall' }, pass);
    expect(sent.status).toBe(200);
    const [row] = await db.select().from(suggestions).where(eq(suggestions.reference, sent.body.data.reference));
    expect(row!.visibility).toBe('internal');
    expect(row!.submittedViaPageId).not.toBeNull();
  });
});
