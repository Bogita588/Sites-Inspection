import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { users } from '../../src/database/schema/users.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { notificationDeliveries, notifications } from '../../src/database/schema/notifications.js';
import { instructionEmails } from '../../src/database/schema/access-links.js';
import { remindUnconfirmed } from '../../src/features/instruction-emails/instruction-emails.service.js';
import { CSRF, buildFixture, type Fixture } from '../setup/fixture.js';

const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string }[], result: { kind: 'sent', messageId: '<m>' } as { kind: string; reason?: string; messageId?: string } }));
vi.mock('../../src/infrastructure/email/index.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getEmailSender: () => ({ mode: 'mailgun', send: async (email: { to: string; subject: string; text: string }) => { mail.sent.push(email); return mail.result; } }),
}));

let f: Fixture;
const path = () => `/projects/${f.projectId}/instructions`;
const tokenIn = (text: string) => /\/l\/([A-Za-z0-9_-]{43})/.exec(text)?.[1] ?? null;
const open = (token: string) => request(f.app).get(`/api/v1/links/${token}`);
const issue = async (title: string, issueNow = true) => {
  const id = (await f.post('consultant', path(), { instructionType: 'work_sequence', dueDate: '2027-01-15', title, body: 'Replace the lintel.' })).body.data.id as string;
  if (issueNow) expect((await f.post('consultant', `${path()}/${id}/transitions`, { to: 'issued' })).status).toBe(200);
  return id;
};
const emails = (id: string, suffix = '') => `${path()}/${id}/emails${suffix}`;
type Draft = { emailId: string; to: string; cc: string[]; party: string; subject: string; body: string; name: string; contactUserId: string };
const prepare = async (id: string, who = 'consultant', body: object = {}) => {
  const response = await f.post(who, emails(id), body);
  expect(response.status).toBe(201);
  return response.body.data as { reference: string; drafts: Draft[] };
};
const draftFor = (drafts: Draft[]) => drafts.find((d) => d.to === 'contractor@test.local')!;

beforeAll(async () => {
  f = await buildFixture();
  expect((await f.patch('ict', '/settings/email', { enabled: true })).status).toBe(200);
});

describe('the prepared email: preparing it', () => {
  it('fills one draft for the contractor with a personal link that opens, copies the team, and sends nothing', async () => {
    const id = await issue('Lintel');
    const { reference, drafts } = await prepare(id);
    const draft = draftFor(drafts);
    const cc = draft.cc;
    expect(drafts).toHaveLength(1);
    expect(draft.subject).toContain(reference);
    expect(draft.body).toContain('Lintel');
    expect(draft.body).toContain('do not forward');
    const token = tokenIn(draft.body)!;
    expect((await open(token)).body.data.state).toBe('valid');
    expect(cc).toContain('pm@test.local');
    expect(cc).not.toContain('consultant@test.local');
    expect(cc).not.toContain('contractor@test.local');
    expect(mail.sent).toEqual([]);
  });

  it('is refused for a draft, and for people who may not issue', async () => {
    const draft = await issue('Not yet', false);
    expect((await f.post('consultant', emails(draft), {})).status).toBe(409);
    const id = await issue('Permissions');
    for (const who of ['contractor', 'client']) expect((await f.post(who, emails(id), {})).status).toBe(403);
    expect((await request(f.app).post(`/api/v1${emails(id)}`).set(CSRF)).status).toBe(401);
  });

  it('withdraws an earlier unconfirmed link when prepared again, but never one already confirmed', async () => {
    const id = await issue('Twice');
    const first = draftFor((await prepare(id)).drafts);
    const second = draftFor((await prepare(id)).drafts);
    expect((await open(tokenIn(first.body)!)).body.data.state).toBe('revoked');
    expect((await open(tokenIn(second.body)!)).body.data.state).toBe('valid');
    expect((await f.post('consultant', emails(id, `/${second.emailId}/confirm`), {})).status).toBe(200);
    const third = draftFor((await prepare(id)).drafts);
    expect((await open(tokenIn(second.body)!)).body.data.state).toBe('valid');
    expect((await open(tokenIn(third.body)!)).body.data.state).toBe('valid');
  });

  const queuedFor = async (id: string) => {
    const ids = (await db.select().from(notifications).where(eq(notifications.entityId, id))).map((n) => n.id);
    return (await db.select().from(notificationDeliveries)).filter((d) => ids.includes(d.notificationId));
  };
  const setStatus = (who: string, status: string) => db.update(users).set({ status }).where(eq(users.id, f.ids[who]!));

  it('leaves the issue email to the issuer for a contractor with no account yet, who is still told in the bell', async () => {
    await setStatus('contractor', 'invited');
    const id = await issue('Automatic');
    expect((await db.select().from(notifications).where(eq(notifications.entityId, id))).some((n) => n.userId === f.ids['contractor'])).toBe(true);
    const queued = await queuedFor(id);
    expect(queued.some((d) => d.userId === f.ids['contractor'])).toBe(false);
    expect(queued.some((d) => d.userId === f.ids['pm'])).toBe(true);
    await setStatus('contractor', 'active');
  });

  it('emails a contractor who has an account automatically when an instruction is issued off site', async () => {
    const id = await issue('Automatic for an account');
    expect((await queuedFor(id)).some((d) => d.userId === f.ids['contractor'])).toBe(true);
  });
});

describe('the prepared email: what happened to it', () => {
  it('shows not emailed, then draft opened, then sent and by whom', async () => {
    const id = await issue('Status');
    const states = async () => (await f.get('consultant', emails(id))).body.data.contacts as { name: string; state: string; confirmedByName: string | null; emailId: string | null }[];
    expect((await states()).find((c) => c.name === 'contractor')!.state).toBe('not_prepared');
    const { drafts } = await prepare(id);
    expect((await states()).find((c) => c.name === 'contractor')!.state).toBe('prepared');
    const emailId = draftFor(drafts).emailId;
    expect((await f.post('consultant', emails(id, `/${emailId}/opened`), {})).status).toBe(200);
    expect((await states()).find((c) => c.name === 'contractor')!.state).toBe('draft_opened');
    expect((await f.post('consultant', emails(id, `/${emailId}/confirm`), {})).status).toBe(200);
    expect((await states()).find((c) => c.name === 'contractor')).toMatchObject({ state: 'sent_confirmed', confirmedByName: expect.any(String) });
    expect((await f.post('consultant', emails(id, `/${emailId}/confirm`), {})).body.data.alreadyConfirmed).toBe(true);
    const audit = await db.select().from(auditLogs).where(eq(auditLogs.entityId, id));
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['instruction.email_prepared', 'instruction.email_confirmed']));
    expect((await f.get('contractor', emails(id))).status).toBe(403);
  });

  it('refuses an email that belongs to another instruction', async () => {
    const a = await issue('Mine');
    const b = await issue('Other');
    const { drafts } = await prepare(a);
    expect((await f.post('consultant', emails(b, `/${draftFor(drafts).emailId}/confirm`), {})).status).toBe(404);
  });
});

describe('the prepared email: send from the platform instead', () => {
  it('sends the same words with a fresh link, withdraws the unused one, and marks it sent', async () => {
    const id = await issue('Platform');
    const first = draftFor((await prepare(id)).drafts);
    mail.sent.length = 0;
    const response = await f.post('consultant', emails(id, `/${first.emailId}/send`), {});
    expect(response.status).toBe(200);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.to).toBe('contractor@test.local');
    const fresh = tokenIn(mail.sent[0]!.text)!;
    expect(fresh).not.toBe(tokenIn(first.body));
    expect((await open(fresh)).body.data.state).toBe('valid');
    expect((await open(tokenIn(first.body)!)).body.data.state).toBe('revoked');
    expect((await f.get('consultant', emails(id))).body.data.contacts.find((c: { name: string }) => c.name === 'contractor').state).toBe('sent_platform');
    expect((await f.post('consultant', emails(id, `/${first.emailId}/send`), {})).status).toBe(409);
  });

  it('says so when it fails, leaves the draft usable, and when email is switched off', async () => {
    const id = await issue('Fails');
    const draft = draftFor((await prepare(id)).drafts);
    mail.result = { kind: 'failed', reason: 'down' };
    const failed = await f.post('consultant', emails(id, `/${draft.emailId}/send`), {});
    expect(failed.status).toBe(409);
    expect((await f.get('consultant', emails(id))).body.data.contacts.find((c: { name: string }) => c.name === 'contractor').state).toBe('prepared');
    expect((await open(tokenIn(draft.body)!)).body.data.state).toBe('valid');
    mail.result = { kind: 'sent', messageId: '<m>' };
    await f.patch('ict', '/settings/email', { enabled: false });
    expect((await f.post('consultant', emails(id, `/${draft.emailId}/send`), {})).status).toBe(409);
    await f.patch('ict', '/settings/email', { enabled: true });
  });
});

describe('the prepared email: the reminder', () => {
  it('tells the issuer and project manager once after a day, and not when confirmed', async () => {
    const waiting = await issue('Chase me');
    await prepare(waiting);
    const confirmed = await issue('Sent already');
    await f.post('consultant', emails(confirmed, `/${draftFor((await prepare(confirmed)).drafts).emailId}/confirm`), {});
    expect(await remindUnconfirmed(new Date())).toBe(0);
    const later = new Date(Date.now() + 25 * 3_600_000);
    expect(await remindUnconfirmed(later)).toBeGreaterThanOrEqual(1);
    const mine = async (who: string, entity: string) => (await db.select().from(notifications).where(eq(notifications.entityId, entity))).filter((n) => n.userId === f.ids[who] && n.event === 'instruction.email_unconfirmed');
    expect(await mine('consultant', waiting)).toHaveLength(1);
    expect(await mine('pm', waiting)).toHaveLength(1);
    expect(await mine('consultant', confirmed)).toHaveLength(0);
    expect(await remindUnconfirmed(later)).toBe(0);
    const rows = await db.select().from(instructionEmails).where(eq(instructionEmails.instructionId, waiting));
    expect(rows[0]!.reminderSentAt).not.toBeNull();
  });
});

describe('the link page: download the instruction as a PDF', () => {
  it('gives the contractor a PDF through the link, and refuses a withdrawn or unknown link', async () => {
    const id = await issue('PDF');
    const draft = draftFor((await prepare(id)).drafts);
    const token = tokenIn(draft.body)!;
    const response = await request(f.app).get(`/api/v1/links/${token}/pdf`).buffer(true).parse((res, cb) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); });
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/pdf');
    expect((response.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    expect((await request(f.app).get(`/api/v1/links/${'x'.repeat(43)}/pdf`)).status).toBe(404);
    await f.post('pm', `${path()}/${id}/links/${f.ids['contractor']}/revoke`);
    expect((await request(f.app).get(`/api/v1/links/${token}/pdf`)).status).toBeGreaterThanOrEqual(400);
  });
});

describe('several people per party', () => {
  let contractorOrg = '';
  let clientOrg = '';
  const addPerson = async (key: string, org: string, orgId: string, roleKey: string) => {
    const [base] = await db.select().from(users).where(eq(users.email, `${org}@test.local`));
    const [row] = await db.insert(users).values({ organisationId: base!.organisationId, email: `${key}@test.local`, passwordHash: base!.passwordHash, fullName: key, status: 'active' }).returning({ id: users.id });
    expect((await f.post('ict', `/projects/${f.projectId}/members`, { userId: row!.id, roleKey, projectOrganisationId: orgId })).status).toBe(201);
    return row!.id;
  };
  const memberOf = async (userId: string) => ((await f.get('pm', `/projects/${f.projectId}/members`)).body.data as { id: string; userId: string; emailDelivery: string }[]).find((m) => m.userId === userId)!;
  const setMode = (memberId: string, mode: string, who = 'pm') => f.patch(who, `/projects/${f.projectId}/members/${memberId}/email-delivery`, { mode });
  const row = (rows: { name: string }[], name: string) => rows.find((r) => r.name === name) as Record<string, unknown>;

  beforeAll(async () => {
    const orgs = (await f.get('pm', `/projects/${f.projectId}`)).body.data.organisations as { id: string; projectRole: string }[];
    contractorOrg = orgs.find((o) => o.projectRole === 'contractor')!.id;
    clientOrg = orgs.find((o) => o.projectRole === 'client')!.id;
    await addPerson('contractor2', 'contractor', contractorOrg, 'contractor_representative');
    await addPerson('client2', 'client', clientOrg, 'client_representative');
  });

  it('prepares each contractor representative their own email, naming the others in "Also sent to", and no one else\'s link', async () => {
    const id = await issue('Two reps');
    const { drafts } = await prepare(id);
    expect(drafts.map((d) => d.name).sort()).toEqual(['contractor', 'contractor2']);
    const [a, b] = drafts as [Draft, Draft];
    expect(tokenIn(a.body)).not.toBe(tokenIn(b.body));
    expect(a.body).toContain(`Also sent to: ${b.name}.`);
    expect(b.body).toContain(`Also sent to: ${a.name}.`);
    expect(a.body).not.toContain(tokenIn(b.body)!);
  });

  it('prepares the client only when asked, for the whole party or for one person, and the contractor then sees them in "Also sent to"', async () => {
    const id = await issue('Tell the client');
    expect((await prepare(id)).drafts.every((d) => d.party === 'contractor')).toBe(true);
    const client = (await prepare(id, 'consultant', { parties: ['client'] })).drafts;
    expect(client.map((d) => d.name).sort()).toEqual(['client', 'client2']);
    expect(client.every((d) => d.party === 'client')).toBe(true);
    const one = (await prepare(id, 'consultant', { userIds: [client[0]!.contactUserId] })).drafts;
    expect(one).toHaveLength(1);
    expect(one[0]!.body).toContain('Also sent to:');
    const again = (await prepare(id)).drafts;
    expect(again[0]!.body).toContain('client');
  });

  it('copies a copy-only person on a colleague\'s email in their own organisation, with no link of their own and never on another party\'s', async () => {
    const copy = await memberOf((await db.select().from(users).where(eq(users.email, 'contractor2@test.local')))[0]!.id);
    expect((await setMode(copy.id, 'copy_only')).status).toBe(200);
    const id = await issue('Copy only');
    const { drafts } = await prepare(id);
    expect(drafts.map((d) => d.name)).toEqual(['contractor']);
    expect(drafts[0]!.cc).toContain('contractor2@test.local');
    expect(drafts[0]!.body).not.toContain('contractor2');
    const client = (await prepare(id, 'consultant', { parties: ['client'] })).drafts;
    for (const d of client) expect(d.cc).not.toContain('contractor2@test.local');
    const status = (await f.get('consultant', emails(id))).body.data.contacts as { name: string; state: string; copiedOn: string[]; emailId: string | null }[];
    expect(row(status, 'contractor2')).toMatchObject({ state: 'copy_only', copiedOn: ['contractor'], emailId: null });
    expect((await f.post('consultant', emails(id), { userIds: [row(status, 'contractor2')['contactUserId']] })).status).toBe(404);
    expect((await setMode(copy.id, 'receives')).status).toBe(200);
    expect((await prepare(id)).drafts.map((d) => d.name).sort()).toEqual(['contractor', 'contractor2']);
  });

  it('is set by the project manager and administrators for outside people only, and audited', async () => {
    const contractor = await memberOf(f.ids['contractor']!);
    expect(contractor.emailDelivery).toBe('receives');
    for (const who of ['contractor', 'client', 'cow']) expect((await setMode(contractor.id, 'copy_only', who)).status).toBe(403);
    expect((await setMode(contractor.id, 'nonsense')).status).toBe(400);
    expect((await setMode(contractor.id, 'copy_only', 'ict')).status).toBe(200);
    expect((await memberOf(f.ids['contractor']!)).emailDelivery).toBe('copy_only');
    await setMode(contractor.id, 'receives');
    const pm = await memberOf(f.ids['pm']!);
    expect((await setMode(pm.id, 'copy_only')).status).toBe(409);
    const audit = await db.select().from(auditLogs).where(eq(auditLogs.projectId, f.projectId));
    expect(audit.some((a) => a.action === 'project.member_email_delivery_changed')).toBe(true);
  });

  it('sends the same words from the platform, including the "Also sent to" line', async () => {
    const id = await issue('Platform two');
    const { drafts } = await prepare(id);
    const first = drafts.find((d) => d.name === 'contractor')!;
    mail.sent.length = 0;
    expect((await f.post('consultant', emails(id, `/${first.emailId}/send`), {})).status).toBe(200);
    expect(mail.sent[0]!.text).toContain('Also sent to: contractor2.');
  });
});
