import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { notifications } from '../../src/database/schema/notifications.js';
import { instructions } from '../../src/database/schema/site-operations.js';
import { CSRF, buildFixture, type Fixture } from '../setup/fixture.js';

// The email going out is not what is tested here: it is caught so nothing is sent.
vi.mock('../../src/infrastructure/email/index.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getEmailSender: () => ({ mode: 'mailgun', send: async () => ({ kind: 'sent', messageId: '<m>' }) }),
}));

let f: Fixture;
const path = () => `/projects/${f.projectId}/instructions`;
const issue = async (title: string) => {
  const id = (await f.post('consultant', path(), { instructionType: 'work_sequence', dueDate: '2027-01-15', title, body: 'Replace the lintel.' })).body.data.id as string;
  expect((await f.post('consultant', `${path()}/${id}/transitions`, { to: 'issued' })).status).toBe(200);
  return id;
};
const record = (who: string, id: string, body: object) => f.post(who, `${path()}/${id}/record-for-contractor`, body);
const now = () => new Date().toISOString();
const asContractor = (_id: string, action: string, extra: object = {}) => ({ contactUserId: f.ids['contractor'], action, method: 'phone_call', happenedAt: now(), ...extra });
const statusOf = async (id: string) => (await db.select().from(instructions).where(eq(instructions.id, id)))[0]!.status;
const history = async (who: string, id: string) => (await f.get(who, `${path()}/${id}/history`)).body.data as { action: string; via: string | null; recorded: { byName: string; method: string; happenedAt: string } | null }[];
const tokenIn = (text: string) => /\/l\/([A-Za-z0-9_-]{43})/.exec(text)?.[1] ?? null;

beforeAll(async () => {
  f = await buildFixture();
  expect((await f.patch('ict', '/settings/email', { enabled: true })).status).toBe(200);
});

describe('recording for the contractor: what moves', () => {
  it('acknowledges as the contractor, and says who wrote it down, how, and when it was said', async () => {
    const id = await issue('Ack by phone');
    const said = now();
    const response = await record('cow', id, asContractor(id, 'acknowledge', { happenedAt: said, method: 'whatsapp' }));
    expect(response.status).toBe(201);
    expect(await statusOf(id)).toBe('acknowledged');
    const entry = (await history('contractor', id)).find((e) => e.action === 'instruction.acknowledged')!;
    expect(entry).toMatchObject({ via: 'recorded', recorded: { byName: 'cow', method: 'whatsapp', happenedAt: said } });
    const [audit] = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, id))).filter((a) => a.action === 'instruction.acknowledged');
    expect(audit!.actorUserId).toBe(f.ids['contractor']);
    expect(audit!.metadata).toMatchObject({ channel: 'recorded', recordedBy: f.ids['cow'], method: 'whatsapp' });
  });

  it('starts the work, takes a question that tells the issuer and project manager, and a progress note that tells no one', async () => {
    const id = await issue('Walk through');
    await record('consultant', id, asContractor(id, 'acknowledge'));
    expect((await record('consultant', id, asContractor(id, 'start_work'))).status).toBe(201);
    expect(await statusOf(id)).toBe('in_progress');
    expect((await record('consultant', id, asContractor(id, 'ask_question', { note: 'Which lintel size?' }))).status).toBe(201);
    const inbox = (await db.select().from(notifications).where(eq(notifications.entityId, id))).filter((n) => n.event === 'instruction.clarification_requested');
    expect(inbox.map((n) => n.userId)).toContain(f.ids['pm']);
    const before = (await db.select().from(notifications).where(eq(notifications.entityId, id))).length;
    expect((await record('consultant', id, asContractor(id, 'progress', { note: 'Half the lintels are in.' }))).status).toBe(201);
    expect((await db.select().from(notifications).where(eq(notifications.entityId, id))).length).toBe(before);
    const talk = (await f.get('contractor', `${path()}/${id}/responses`)).body.data as { body: string; recordedByName: string | null; recordedMethod: string | null }[];
    expect(talk).toEqual([
      expect.objectContaining({ body: 'Which lintel size?', recordedByName: 'consultant', recordedMethod: 'phone_call' }),
      expect.objectContaining({ body: 'Half the lintels are in.', recordedByName: 'consultant' }),
    ]);
  });

  it('shows the contractor, on their link page, that it was recorded for them', async () => {
    const id = await issue('Link page');
    const prepared = await f.post('consultant', `${path()}/${id}/emails`, {});
    const token = tokenIn((prepared.body.data.drafts as { to: string; body: string }[]).find((d) => d.to === 'contractor@test.local')!.body)!;
    await record('consultant', id, asContractor(id, 'acknowledge', { method: 'in_person' }));
    await record('consultant', id, asContractor(id, 'progress', { note: 'Told me on site.' }));
    const view = (await request(f.app).get(`/api/v1/links/${token}`)).body.data;
    expect(view.acknowledgedBy).toMatchObject({ name: 'contractor', recordedByName: 'consultant', recordedMethod: 'in_person' });
    expect(view.conversation[0]).toMatchObject({ body: 'Told me on site.', recordedByName: 'consultant', recordedMethod: 'phone_call' });
  });
});

describe('recording for the contractor: finished work', () => {
  it('moves it to verification, and the person who wrote it down cannot be the one to check it', async () => {
    const id = await issue('Finished by phone');
    await record('cow', id, asContractor(id, 'acknowledge'));
    await record('cow', id, asContractor(id, 'start_work'));
    expect((await record('cow', id, asContractor(id, 'submit_work', { note: 'Lintel replaced, told me by phone.' }))).status).toBe(201);
    expect(await statusOf(id)).toBe('submitted_for_verification');
    const own = await f.post('cow', `${path()}/${id}/transitions`, { to: 'site_verified', comment: 'Checked the lintel on site' });
    expect(own.status).toBe(403);
    expect(own.body.error.message).toContain('recorded this finished work');
    const other = await f.post('pm', `${path()}/${id}/transitions`, { to: 'completed', comment: 'Checked with the clerk of works' });
    expect(other.status).toBe(200);
  });

  it('lets someone else check it, and does not stop the person who did not record it', async () => {
    const id = await issue('Recorded by consultant');
    await record('consultant', id, asContractor(id, 'acknowledge'));
    await record('consultant', id, asContractor(id, 'start_work'));
    await record('consultant', id, asContractor(id, 'submit_work', { note: 'Done, reported by phone.' }));
    expect((await f.post('pm', `${path()}/${id}/transitions`, { to: 'completed', comment: 'Verified directly' })).status).toBe(200);
  });
});

describe('recording for the contractor: what is refused', () => {
  it('is for people who may issue, and not the contractor, the client or the administrator', async () => {
    const id = await issue('Permissions');
    for (const who of ['contractor', 'client', 'ict']) expect((await record(who, id, asContractor(id, 'acknowledge'))).status).toBe(403);
    expect((await request(f.app).post(`/api/v1${path()}/${id}/record-for-contractor`).set(CSRF).send(asContractor(id, 'acknowledge'))).status).toBe(401);
    expect(await statusOf(id)).toBe('issued');
  });

  it('refuses a future time, a time before issue, and a person who is not a contractor representative', async () => {
    const id = await issue('Bad time');
    expect((await record('cow', id, asContractor(id, 'acknowledge', { happenedAt: new Date(Date.now() + 3_600_000).toISOString() }))).status).toBe(400);
    expect((await record('cow', id, asContractor(id, 'acknowledge', { happenedAt: new Date(Date.now() - 86_400_000).toISOString() }))).status).toBe(400);
    expect((await record('cow', id, asContractor(id, 'acknowledge', { contactUserId: f.ids['client'] }))).status).toBe(409);
    expect((await record('cow', id, asContractor(id, 'acknowledge', { contactUserId: f.ids['pm'] }))).status).toBe(409);
    expect(await statusOf(id)).toBe('issued');
  });

  it('needs words for a question, a note and finished work, and a known method', async () => {
    const id = await issue('Needs words');
    for (const action of ['ask_question', 'progress', 'submit_work']) expect((await record('cow', id, asContractor(id, action))).status).toBe(400);
    expect((await record('cow', id, asContractor(id, 'acknowledge', { method: 'carrier_pigeon' }))).status).toBe(400);
    expect((await record('cow', id, asContractor(id, 'acknowledge', { extra: 1 }))).status).toBe(400);
  });

  it('refuses a draft, a closed instruction, and a step the instruction is not ready for', async () => {
    const draft = (await f.post('consultant', path(), { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Draft only', body: 'Not issued yet.' })).body.data.id as string;
    expect((await record('cow', draft, asContractor(draft, 'acknowledge'))).status).toBe(404);
    const id = await issue('Skip ahead');
    expect((await record('cow', id, asContractor(id, 'acknowledge'))).status).toBe(201);
    expect((await record('cow', id, asContractor(id, 'acknowledge'))).status).toBe(409);
    const closed = await issue('Withdrawn');
    expect((await f.post('consultant', `${path()}/${closed}/transitions`, { to: 'withdrawn', comment: 'No longer needed' })).status).toBe(200);
    expect((await record('cow', closed, asContractor(closed, 'progress', { note: 'Too late' }))).status).toBe(409);
  });
});
