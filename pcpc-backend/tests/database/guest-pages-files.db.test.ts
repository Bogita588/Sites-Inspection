import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { instructions } from '../../src/database/schema/site-operations.js';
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
type Target = { instructionId: string } | { suggestionId: string };
type FileOver = { filename?: string; mimeType?: string; sizeBytes?: number };
/** Register a file through the page, send the bytes as the browser would, then confirm. */
async function addFile(token: string, pass: string, target: Target, over: FileOver = {}) {
  const file = { filename: 'evidence.jpg', mimeType: 'image/jpeg', sizeBytes: 2048, ...over };
  const registered = await guest('post', `/guest/${token}/files`, { ...target, ...file }, pass);
  if (registered.status !== 201) return registered;
  const id = registered.body.data.attachment.id as string;
  const [row] = await db.select().from(attachments).where(eq(attachments.id, id));
  storage.simulateUpload(row!.storageKey, file.sizeBytes);
  return guest('post', `/guest/${token}/files/${id}/confirm`, {}, pass);
}
async function suggest(token: string, pass: string, text = 'Please add a handrail here') {
  const sent = await guest('post', `/guest/${token}/actions`, { action: 'suggest', description: text }, pass);
  expect(sent.status).toBe(200);
  const view = (await guest('get', `/guest/${token}`)).body.data;
  return view.yourSuggestions.find((entry: { reference: string }) => entry.reference === sent.body.data.reference).id as string;
}
const statusOf = async (id: string) => (await db.select().from(instructions).where(eq(instructions.id, id)))[0]!.status;

beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  f = await buildFixture();
  expect((await f.patch('ict', '/settings/email', { enabled: true })).status).toBe(200);
  visitId = (await f.post('pm', `${P()}/site-visits`, { purpose: 'Guest files visit' })).body.data.id as string;
});
afterAll(() => overrideStorage(null));

describe('the contractor adding photos and documents', () => {
  it('attaches a photo and a document to the instruction, and they reach the system, marked as sent from the page', async () => {
    const id = await issueInstruction('With evidence');
    const { token } = await makePage('contractor');
    const pass = await confirmed(token);
    expect((await addFile(token, pass, { instructionId: id })).status).toBe(200);
    expect((await addFile(token, pass, { instructionId: id }, { filename: 'test-certificate.pdf', mimeType: 'application/pdf', sizeBytes: 4096 })).status).toBe(200);

    const rows = await db.select().from(attachments).where(and(eq(attachments.entityType, 'instruction'), eq(attachments.entityId, id)));
    expect(rows.map((row) => row.originalFilename).sort()).toEqual(['evidence.jpg', 'test-certificate.pdf']);
    expect(rows.every((row) => row.status === 'uploaded' && row.uploadedBy === f.ids['contractor'])).toBe(true);
    // The project manager sees them in the system, because they are the same records.
    const seen = await f.get('pm', `${P()}/attachments?entityType=instruction&entityId=${id}`);
    expect(seen.body.data).toHaveLength(2);
    const trail = await db.select().from(auditLogs).where(eq(auditLogs.action, 'attachment.registered'));
    expect(JSON.stringify(trail.map((entry) => entry.metadata))).toContain('guest_page');
    // The page counts them.
    const view = (await guest('get', `/guest/${token}`)).body.data;
    expect(view.instructions.find((entry: { id: string }) => entry.id === id).photoCount).toBe(2);
  });

  it('can mark work done with no files at all: files are optional', async () => {
    const id = await issueInstruction('No files');
    const { token } = await makePage('contractor');
    const pass = await confirmed(token);
    expect((await guest('post', `/guest/${token}/actions`, { action: 'report_done', instructionId: id, note: 'Finished and ready to check' }, pass)).status).toBe(200);
    expect(await statusOf(id)).toBe('submitted_for_verification');
  });

  it('cannot add files to work already reported done, to a draft, or to an instruction on another inspection', async () => {
    const reported = await issueInstruction('Already reported');
    const draft = (await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Draft', body: 'Not issued yet.', siteVisitId: visitId })).body.data.id as string;
    const otherVisit = (await f.post('pm', `${P()}/site-visits`, { purpose: 'Another visit' })).body.data.id as string;
    const elsewhere = (await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Elsewhere', body: 'On another visit.', siteVisitId: otherVisit })).body.data.id as string;
    expect((await f.post('consultant', `${P()}/instructions/${elsewhere}/transitions`, { to: 'issued' })).status).toBe(200);
    const { token } = await makePage('contractor');
    const pass = await confirmed(token);
    expect((await guest('post', `/guest/${token}/actions`, { action: 'report_done', instructionId: reported, note: 'Finished and ready to check' }, pass)).status).toBe(200);
    expect((await addFile(token, pass, { instructionId: reported })).status).toBe(409);
    expect((await addFile(token, pass, { instructionId: draft })).status).toBe(404);
    expect((await addFile(token, pass, { instructionId: elsewhere })).status).toBe(404);
  });

  it('refuses a file type the app does not accept, and one that is too big', async () => {
    const id = await issueInstruction('Bad files');
    const { token } = await makePage('contractor');
    const pass = await confirmed(token);
    expect((await addFile(token, pass, { instructionId: id }, { filename: 'run.exe', mimeType: 'application/x-msdownload' })).status).toBe(400);
    expect((await addFile(token, pass, { instructionId: id }, { sizeBytes: 900 * 1024 * 1024 })).status).toBe(400);
  });

  it('needs the code first, a pass for this page, and a page that still works', async () => {
    const id = await issueInstruction('Needs a pass');
    const mine = await makePage('contractor');
    expect((await guest('post', `/guest/${mine.token}/files`, { instructionId: id, filename: 'a.jpg', mimeType: 'image/jpeg', sizeBytes: 100 })).status).toBe(403);
    const theirs = await confirmed((await makePage('client')).token);
    expect((await addFile(mine.token, theirs, { instructionId: id })).status).toBe(403);
    const pass = await confirmed(mine.token);
    expect((await f.post('pm', `${P()}/guest-pages/${mine.id}/revoke`)).status).toBe(200);
    expect((await addFile(mine.token, pass, { instructionId: id })).status).toBe(409);
  });
});

describe('the contractor replying and asking questions', () => {
  it('sends a reply and a question to PLENG, and both show in the system and on the page', async () => {
    const id = await issueInstruction('Needs a reply');
    const { token } = await makePage('contractor');
    const pass = await confirmed(token);
    expect((await guest('post', `/guest/${token}/actions`, { action: 'reply', instructionId: id, kind: 'response', text: 'We start on Monday' }, pass)).status).toBe(200);
    expect((await guest('post', `/guest/${token}/actions`, { action: 'reply', instructionId: id, kind: 'question', text: 'Which grade of steel do we use?' }, pass)).status).toBe(200);

    const inSystem = (await f.get('pm', `${P()}/instructions/${id}/responses`)).body.data as { kind: string; body: string }[];
    expect(inSystem.map((entry) => entry.kind)).toEqual(expect.arrayContaining(['response', 'clarification_request']));
    const thread = (await guest('get', `/guest/${token}`)).body.data.instructions.find((entry: { id: string }) => entry.id === id).thread as { body: string; fromYou: boolean }[];
    expect(thread.map((entry) => entry.body)).toEqual(expect.arrayContaining(['We start on Monday', 'Which grade of steel do we use?']));
    expect(thread.every((entry) => entry.fromYou)).toBe(true);
  });

  it("shows the consultant's answer on the page", async () => {
    const id = await issueInstruction('Answered');
    const { token } = await makePage('contractor');
    const pass = await confirmed(token);
    await guest('post', `/guest/${token}/actions`, { action: 'reply', instructionId: id, kind: 'question', text: 'Is grade 60 acceptable?' }, pass);
    expect((await f.post('consultant', `${P()}/instructions/${id}/responses`, { kind: 'clarification_reply', body: 'Yes, grade 60 is fine.' })).status).toBe(201);
    const thread = (await guest('get', `/guest/${token}`)).body.data.instructions.find((entry: { id: string }) => entry.id === id).thread as { body: string; fromYou: boolean }[];
    expect(thread.find((entry) => entry.body === 'Yes, grade 60 is fine.')?.fromYou).toBe(false);
  });

  it('is never open to the client or beneficiary', async () => {
    const id = await issueInstruction('Not theirs to answer');
    const { token } = await makePage('client');
    const pass = await confirmed(token);
    const refused = await guest('post', `/guest/${token}/actions`, { action: 'reply', instructionId: id, kind: 'response', text: 'I will answer for them' }, pass);
    expect([403, 404, 409]).toContain(refused.status);
  });
});

describe('the client adding photos and documents to a suggestion', () => {
  it('attaches them to their own suggestion, which only PLENG sees until it is decided', async () => {
    const { token } = await makePage('client');
    const pass = await confirmed(token);
    const suggestionId = await suggest(token, pass);
    expect((await addFile(token, pass, { suggestionId })).status).toBe(200);
    expect((await addFile(token, pass, { suggestionId }, { filename: 'sketch.pdf', mimeType: 'application/pdf', sizeBytes: 3000 })).status).toBe(200);

    const rows = await db.select().from(attachments).where(and(eq(attachments.entityType, 'suggestion'), eq(attachments.entityId, suggestionId)));
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.uploadedBy === f.ids['client'])).toBe(true);
    expect((await f.get('pm', `${P()}/attachments?entityType=suggestion&entityId=${suggestionId}`)).body.data).toHaveLength(2);
  });

  it('cannot attach files to an instruction, or to a suggestion that is not theirs', async () => {
    const instructionId = await issueInstruction('Not for client files');
    const client = await makePage('client');
    const clientPass = await confirmed(client.token);
    expect((await addFile(client.token, clientPass, { instructionId })).status).toBe(409);

    const contractor = await makePage('contractor');
    const contractorPass = await confirmed(contractor.token);
    const theirs = await suggest(contractor.token, contractorPass, 'A suggestion from the contractor');
    expect((await addFile(client.token, clientPass, { suggestionId: theirs })).status).toBe(404);
  });

  it('can no longer add files once the project manager has decided the suggestion', async () => {
    const { token } = await makePage('client');
    const pass = await confirmed(token);
    const suggestionId = await suggest(token, pass, 'Move the gate to the east side');
    expect((await f.post('pm', `${P()}/suggestions/${suggestionId}/decision`, { decision: 'accepted' })).status).toBe(200);
    expect((await addFile(token, pass, { suggestionId })).status).toBe(409);
  });
});
