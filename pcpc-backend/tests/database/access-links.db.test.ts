import { createHash } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { accessLinks } from '../../src/database/schema/access-links.js';
import { notificationDeliveries, notifications } from '../../src/database/schema/notifications.js';
import { instructions } from '../../src/database/schema/site-operations.js';
import { users } from '../../src/database/schema/users.js';
import { provideEmailLink } from '../../src/features/access-links/index.js';
import { deliverDue } from '../../src/features/notifications/notifications.delivery.js';
import type { EmailSender } from '../../src/infrastructure/email/email.types.js';
import { CSRF, buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
const BASE = 'https://app.test';
let clock = Date.now() + 3_600_000;
const tick = () => new Date((clock += 600_000));

const path = () => `/projects/${f.projectId}/instructions`;
const issue = async (title: string) => {
  const id = (await f.post('consultant', path(), { instructionType: 'work_sequence', dueDate: '2027-01-15', title, body: 'Replace the cracked lintel.' })).body.data.id as string;
  expect((await f.post('consultant', `${path()}/${id}/transitions`, { to: 'issued' })).status).toBe(200);
  return id;
};
const sendAll = async () => {
  const calls: { to: string; text: string }[] = [];
  const sender = { mode: 'mailgun', send: vi.fn(async (email: { to: string; text: string }) => { calls.push(email); return { kind: 'sent', messageId: '<id>' }; }) } as unknown as EmailSender;
  const counts = await deliverDue(sender, { now: tick(), baseUrl: BASE, linkProvider: provideEmailLink });
  return { calls, counts };
};
const tokenIn = (text: string) => /\/l\/([A-Za-z0-9_-]{43})/.exec(text)?.[1] ?? null;
const open = (token: string) => request(f.app).get(`/api/v1/links/${token}`);
const setStatus = (who: string, status: string) => db.update(users).set({ status }).where(eq(users.id, f.ids[who]!));
/** Issues an instruction and returns the token the invited contractor was emailed. */
const issueAndEmail = async (title: string) => {
  const id = await issue(title);
  // Contractors are not emailed automatically on issue: the issuer prepares the email, and its text carries the link.
  const prepared = await f.post('consultant', `${path()}/${id}/emails`, {});
  expect(prepared.status).toBe(201);
  const draft = (prepared.body.data.drafts as { to: string; body: string }[]).find((d) => d.to === 'contractor@test.local')!;
  return { id, token: tokenIn(draft.body)!, mail: { text: draft.body } };
};
const links = (_who: string, id: string, suffix = '') => `${path()}/${id}/links${suffix}`;

beforeAll(async () => {
  f = await buildFixture();
  expect((await f.patch('ict', '/settings/email', { enabled: true })).status).toBe(200);
  await setStatus('contractor', 'invited');
});

describe('email links: reaching a person who has never signed in', () => {
  it('emails an invited contractor a link, keeps only its hash, and sends no sign-in link or settings link', async () => {
    const { token, mail, id } = await issueAndEmail('Lintel');
    expect(token).not.toBeNull();
    expect(mail.text).toContain(`/l/${token}`);
    expect(mail.text).not.toContain('/account');
    const [row] = await db.select().from(accessLinks).where(eq(accessLinks.recordId, id));
    expect(row!.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(JSON.stringify(row)).not.toContain(token);
    expect(row).toMatchObject({ recipientUserId: f.ids['contractor'], purpose: 'view', recordType: 'instruction', projectId: f.projectId });
    // Issuing sends the contractor no automatic email: the issuer sends the prepared one.
    const queued = await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.userId, f.ids['contractor']!));
    expect(queued).toEqual([]);
  });

  it('still skips an invited member of PLENG staff, and queues nothing for a disabled contractor', async () => {
    await sendAll();
    await setStatus('pm', 'invited');
    await issue('Staff');
    expect((await sendAll()).counts.skipped).toBe(1);
    await setStatus('pm', 'active');
    await setStatus('contractor', 'disabled');
    await issue('Disabled');
    expect((await sendAll()).counts.skipped).toBe(0);
    await setStatus('contractor', 'invited');
  });

  it('gives a retried email one working link only', async () => {
    const id = await issue('Retry');
    // An ordinary email to the contractor, so a delivery exists to retry.
    expect((await f.post('consultant', `${path()}/${id}/emails`, {})).status).toBe(201);
    expect((await f.post('ict', links('ict', id, `/${f.ids['contractor']}/renew`))).status).toBe(201);
    const [d] = await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.userId, f.ids['contractor']!)).orderBy(desc(notificationDeliveries.createdAt)).limit(1);
    const input = { deliveryId: d!.id, userId: f.ids['contractor']!, userStatus: 'invited', roleKey: 'contractor_representative', projectId: f.projectId, entityType: 'instruction', entityId: id };
    const first = (await provideEmailLink(input))!;
    const second = (await provideEmailLink(input))!;
    expect((await open(first)).body.data.state).toBe('revoked');
    expect((await open(second)).body.data.state).toBe('valid');
  });

  it('makes no link for a role that is not reached by email alone, or for something that is not an instruction', async () => {
    const base = { deliveryId: crypto.randomUUID(), userId: f.ids['pm']!, userStatus: 'invited', projectId: f.projectId, entityType: 'instruction', entityId: crypto.randomUUID() };
    expect(await provideEmailLink({ ...base, roleKey: 'project_manager' })).toBeNull();
    expect(await provideEmailLink({ ...base, roleKey: 'contractor_representative', entityType: 'project' })).toBeNull();
    expect(await provideEmailLink({ ...base, roleKey: 'contractor_representative', userStatus: 'active' })).toBeNull();
  });
});

describe('email links: opening one', () => {
  it('shows the instruction with no sign-in, never caches it, and records the first open in the audit trail', async () => {
    const { token } = await issueAndEmail('Open me');
    const response = await open(token);
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
    expect(response.headers['x-robots-tag']).toContain('noindex');
    expect(response.body.data).toMatchObject({
      state: 'valid',
      contactName: expect.any(String),
      project: { name: 'Test Project' },
      instruction: { title: 'Open me', body: 'Replace the cracked lintel.', status: 'issued', dueDate: '2027-01-15' },
      files: [],
    });
    await open(token);
    const [row] = await db.select().from(accessLinks).where(eq(accessLinks.tokenHash, createHash('sha256').update(token).digest('hex')));
    expect(row!.openCount).toBe(2);
    const audit = (await f.get('ict', '/audit-logs?action=link.opened')).body;
    expect(JSON.stringify(audit)).toContain(row!.id);
  });

  it('says only "not valid" for a token that is not ours, with no detail', async () => {
    for (const bad of ['abc', 'x'.repeat(43)]) {
      const r = await open(bad);
      expect(r.status).toBe(200);
      expect(r.body.data).toEqual({ state: 'invalid' });
    }
  });

  it('shows nothing the contractor\'s role may not see', async () => {
    const { token, id } = await issueAndEmail('Internal');
    await db.update(instructions).set({ visibility: 'internal' }).where(eq(instructions.id, id));
    expect((await open(token)).body.data).toEqual({ state: 'invalid' });
  });

  it('stops opening for a person who has left the project or been disabled', async () => {
    const { token } = await issueAndEmail('Leaver');
    await setStatus('contractor', 'disabled');
    expect((await open(token)).body.data.state).toBe('revoked');
    await setStatus('contractor', 'invited');
    expect((await open(token)).body.data.state).toBe('valid');
  });

  it('works for 90 days after the instruction is closed, then expires, and reopening brings it back', async () => {
    const { token, id } = await issueAndEmail('Closed');
    const closeAgo = (days: number) => db.update(instructions).set({ status: 'completed', updatedAt: new Date(Date.now() - days * 86_400_000) }).where(eq(instructions.id, id));
    await closeAgo(89);
    const near = (await open(token)).body.data;
    expect(near.state).toBe('valid');
    expect(near.instruction.linkEndsOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await closeAgo(91);
    expect((await open(token)).body.data).toEqual({ state: 'expired', projectName: 'Test Project' });
    await db.update(instructions).set({ status: 'in_progress', updatedAt: new Date() }).where(eq(instructions.id, id));
    expect((await open(token)).body.data.state).toBe('valid');
  });
});

describe('email links: the project manager\'s controls', () => {
  it('list who was sent a link and whether they opened it, for the project manager and administrators only', async () => {
    const { token, id } = await issueAndEmail('Panel');
    await open(token);
    const listed = await f.get('pm', links('pm', id));
    expect(listed.status).toBe(200);
    expect(listed.body.data.contacts).toEqual([expect.objectContaining({ userId: f.ids['contractor'], linksSent: 1, workingLinks: 1, openCount: 1, hasAccount: false })]);
    expect((await f.get('ict', links('ict', id))).status).toBe(200);
    for (const who of ['consultant', 'cow', 'client']) expect((await f.get(who, links(who, id))).status).toBe(403);
    expect((await request(f.app).get(`/api/v1${links('x', id)}`)).status).toBe(401);
  });

  it('withdraw a contact\'s links, and a withdrawn link says so', async () => {
    const { token, id } = await issueAndEmail('Revoke');
    expect((await f.post('cow', links('cow', id, `/${f.ids['contractor']}/revoke`))).status).toBe(403);
    const response = await f.post('pm', links('pm', id, `/${f.ids['contractor']}/revoke`));
    expect(response.status).toBe(200);
    expect(response.body.data.withdrawn).toBe(1);
    expect((await open(token)).body.data).toEqual({ state: 'revoked', projectName: 'Test Project' });
    expect((await f.get('pm', links('pm', id))).body.data.contacts[0].workingLinks).toBe(0);
  });

  it('send a fresh link: the old one stays dead, and the new one arrives in an ordinary email', async () => {
    const { token: old, id } = await issueAndEmail('Renew');
    const response = await f.post('ict', links('ict', id, `/${f.ids['contractor']}/renew`));
    expect(response.status).toBe(201);
    expect((await open(old)).body.data.state).toBe('revoked');
    const { calls } = await sendAll();
    const mail = calls.find((c) => c.to === 'contractor@test.local' && c.text.includes('Renew'))!;
    const fresh = tokenIn(mail.text)!;
    expect(fresh).not.toBe(old);
    expect((await open(fresh)).body.data.state).toBe('valid');
    expect((await open(old)).body.data.state).toBe('revoked');
  });

  it('refuse a person who was never sent a link, and an instruction from another project', async () => {
    const id = await issue('Nobody');
    expect((await f.post('pm', links('pm', id, `/${f.ids['client']}/revoke`))).status).toBe(404);
    const other = (await f.post('ict', '/projects', { name: 'Other project', slug: 'other-project' })).body.data?.id as string | undefined;
    if (other) expect((await f.get('ict', `/projects/${other}/instructions/${id}/links`)).status).toBe(404);
  });
});

describe('email links: "send me a new one"', () => {
  it('tells the project manager once a day, and answers the same for any token', async () => {
    const { token, id } = await issueAndEmail('Ask');
    await f.post('pm', links('pm', id, `/${f.ids['contractor']}/revoke`));
    const ask = (t: string) => request(f.app).post(`/api/v1/links/${t}/request-new`).set(CSRF);
    const countFor = async () => (await db.select().from(notifications).where(eq(notifications.userId, f.ids['pm']!))).filter((n) => n.event === 'instruction.link_requested' && n.entityId === id).length;
    expect(await countFor()).toBe(0);
    const first = await ask(token);
    expect(first.status).toBe(202);
    expect(first.body.data).toEqual({ received: true });
    expect(await countFor()).toBe(1);
    expect((await ask(token)).status).toBe(202);
    expect(await countFor()).toBe(1);
    const unknown = await ask('x'.repeat(43));
    expect(unknown.status).toBe(202);
    expect(unknown.body.data).toEqual({ received: true });
  });
});
