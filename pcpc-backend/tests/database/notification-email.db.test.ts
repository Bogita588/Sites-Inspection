import { asc, eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { notificationDeliveries, notifications } from '../../src/database/schema/notifications.js';
import { users } from '../../src/database/schema/users.js';
import { deliverDue, LEASE_MS, RETRY_DELAYS_MS } from '../../src/features/notifications/notifications.delivery.js';
import type { EmailSender, SendResult } from '../../src/infrastructure/email/email.types.js';
import { CSRF, buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
const BASE = 'https://app.test';
// An hour ahead of the real clock, so rows queued by the test (due "now") are always already due at T0.
const T0 = new Date(Date.now() + 3_600_000);
const later = (ms: number) => new Date(T0.getTime() + ms);

const instructionsPath = () => `/projects/${f.projectId}/instructions`;
const issueOne = async (title = 'Replace cracked lintel') => {
  const id = (await f.post('consultant', instructionsPath(), { instructionType: 'work_sequence', dueDate: '2027-01-15', title, body: 'Do it.' })).body.data.id as string;
  return { id, draft: id, issue: () => f.post('consultant', `${instructionsPath()}/${id}/transitions`, { to: 'issued' }) };
};
const deliveriesFor = async (who: string) => db.select().from(notificationDeliveries).where(eq(notificationDeliveries.userId, f.ids[who]!)).orderBy(asc(notificationDeliveries.id));
const fake = (results: SendResult[], mode: EmailSender['mode'] = 'mailgun'): EmailSender & { calls: unknown[] } => {
  const calls: unknown[] = [];
  return { mode, calls, send: vi.fn(async (email) => { calls.push(email); return results.shift() ?? { kind: 'sent', messageId: '<id>' }; }) } as unknown as EmailSender & { calls: unknown[] };
};
const putPref = (who: string, category: string, body: object) => request(f.app).put(`/api/v1/me/notification-preferences/${category}`).set(CSRF).set('Cookie', f.jar[who]!).send(body);
const resetDeliveries = async () => { await db.update(notificationDeliveries).set({ status: 'sent' }); };

beforeAll(async () => {
  f = await buildFixture();
  expect((await f.patch('ict', '/settings/email', { enabled: true })).status).toBe(200);
  // These tests are about the project manager's email. A contractor with no account yet reads by the email the issuer prepares, so is never queued here
  // (a contractor with an account is emailed by the platform: see event-email.db.test.ts).
  await db.update(users).set({ status: 'invited' }).where(eq(users.id, f.ids['contractor']!));
});

describe('email: queueing', () => {
  it('queues one email for the project manager, none for the contractor (the issuer sends that one), none for the actor and none for a draft', async () => {
    const ins = await issueOne();
    expect((await deliveriesFor('contractor')).length + (await deliveriesFor('pm')).length).toBe(0);
    expect((await ins.issue()).status).toBe(200);
    expect(await deliveriesFor('contractor')).toEqual([]);
    expect((await deliveriesFor('pm')).map((d) => d.status)).toEqual(['pending']);
    expect(await deliveriesFor('consultant')).toEqual([]);
    expect(await deliveriesFor('client')).toEqual([]);
  });
});

describe('email: preferences', () => {
  it('start on for everyone, and can be switched off and on', async () => {
    const first = await f.get('cow', '/me/notification-preferences');
    expect(first.status).toBe(200);
    expect(first.body.data.categories).toEqual([
      { category: 'instruction', label: expect.any(String), emailEnabled: true },
      { category: 'suggestion', label: expect.any(String), emailEnabled: true },
      { category: 'project', label: expect.any(String), emailEnabled: true },
      { category: 'inspection', label: expect.any(String), emailEnabled: true },
      { category: 'report', label: expect.any(String), emailEnabled: true },
    ]);
    expect((await putPref('cow', 'instruction', { emailEnabled: false })).body.data.emailEnabled).toBe(false);
    expect((await f.get('cow', '/me/notification-preferences')).body.data.categories[0].emailEnabled).toBe(false);
    expect((await putPref('cow', 'instruction', { emailEnabled: true })).body.data.emailEnabled).toBe(true);
  });

  it('are the person\'s own, and validated', async () => {
    expect((await putPref('cow', 'nonsense', { emailEnabled: false })).status).toBe(400);
    expect((await putPref('cow', 'instruction', { emailEnabled: 'no' })).status).toBe(400);
    expect((await putPref('cow', 'instruction', { emailEnabled: true, userId: f.ids['pm'] })).status).toBe(400);
    expect((await request(f.app).get('/api/v1/me/notification-preferences')).status).toBe(401);
  });

  it('keep the in-app notice but queue no email when switched off', async () => {
    await putPref('pm', 'instruction', { emailEnabled: false });
    const before = (await deliveriesFor('pm')).length;
    const ins = await issueOne('Another one');
    await ins.issue();
    expect((await deliveriesFor('pm')).length).toBe(before);
    const inbox = (await f.get('pm', '/me/notifications?limit=50')).body.data.items as { entityId: string }[];
    expect(inbox.some((n) => n.entityId === ins.id)).toBe(true);
    await putPref('pm', 'instruction', { emailEnabled: true });
  });
});

describe('email: delivery', () => {
  it('sends what is due, with the person\'s name, the project and a link, and records the result', async () => {
    await resetDeliveries();
    const ins = await issueOne('Lintel check');
    await ins.issue();
    const sender = fake([]);
    const counts = await deliverDue(sender, { now: T0, baseUrl: BASE });
    expect(counts).toEqual({ sent: 1, skipped: 0, retrying: 0, failed: 0 });
    const toContractor = (sender.calls as { to: string; subject: string; text: string }[]).find((c) => c.to === 'pm@test.local')!;
    expect(toContractor.subject).toContain('Test Project');
    // The link opens the project by its name, and the reference sits beside the name.
    expect(toContractor.text).toContain(`${BASE}/projects/test-project/sim/follow-up?open=`);
    expect(toContractor.subject).toContain('PRJ-');
    const rows = await deliveriesFor('pm');
    expect(rows.at(-1)).toMatchObject({ status: 'sent', attempts: 1, providerMessageId: '<id>' });
    // Nothing left to send.
    expect(await deliverDue(sender, { now: T0, baseUrl: BASE })).toEqual({ sent: 0, skipped: 0, retrying: 0, failed: 0 });
  });

  it('marks the email skipped, not sent, in log-only mode', async () => {
    await resetDeliveries();
    await (await issueOne('Log only')).issue();
    const sender = fake(Array(1).fill({ kind: 'skipped', reason: 'Email is not configured' }), 'log');
    expect(await deliverDue(sender, { now: T0, baseUrl: BASE })).toMatchObject({ sent: 0, skipped: 1 });
    expect((await deliveriesFor('pm')).at(-1)).toMatchObject({ status: 'skipped', lastError: 'Email is not configured' });
  });

  it('skips a person who has been disabled or has left the project', async () => {
    await resetDeliveries();
    await (await issueOne('Leaver')).issue();
    await db.update(users).set({ status: 'disabled' }).where(eq(users.id, f.ids['pm']!));
    const sender = fake([]);
    const counts = await deliverDue(sender, { now: T0, baseUrl: BASE });
    expect(counts).toMatchObject({ sent: 0, skipped: 1 });
    expect((await deliveriesFor('pm')).at(-1)).toMatchObject({ status: 'skipped', lastError: 'The person is not an active user' });
    await db.update(users).set({ status: 'active' }).where(eq(users.id, f.ids['pm']!));
  });

  it('retries on the schedule, then gives up, and never touches the notification', async () => {
    await resetDeliveries();
    await (await issueOne('Flaky')).issue();
    const failing = (): SendResult => ({ kind: 'failed', retry: true, reason: 'Mailgun answered 503' });
    const notesBefore = await db.select().from(notifications);
    let now = T0;
    for (let attempt = 1; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      const counts = await deliverDue(fake([failing()]), { now, baseUrl: BASE });
      expect(counts.retrying).toBe(1);
      const row = (await deliveriesFor('pm')).at(-1)!;
      expect(row).toMatchObject({ status: 'pending', attempts: attempt, lastError: 'Mailgun answered 503' });
      expect(row.nextAttemptAt.getTime()).toBe(now.getTime() + RETRY_DELAYS_MS[attempt - 1]!);
      // Not due before its time.
      expect(await deliverDue(fake([]), { now: new Date(now.getTime() + RETRY_DELAYS_MS[attempt - 1]! - 1), baseUrl: BASE })).toEqual({ sent: 0, skipped: 0, retrying: 0, failed: 0 });
      now = new Date(now.getTime() + RETRY_DELAYS_MS[attempt - 1]!);
    }
    expect(await deliverDue(fake([failing()]), { now, baseUrl: BASE })).toMatchObject({ failed: 1, retrying: 0 });
    expect((await deliveriesFor('pm')).at(-1)).toMatchObject({ status: 'failed', attempts: RETRY_DELAYS_MS.length + 1 });
    expect(await db.select().from(notifications)).toEqual(notesBefore);
  });

  it('does not retry a permanent failure', async () => {
    await resetDeliveries();
    await (await issueOne('Bad address')).issue();
    const counts = await deliverDue(fake([{ kind: 'failed', retry: false, reason: 'Mailgun answered 422' }]), { now: T0, baseUrl: BASE });
    expect(counts).toMatchObject({ failed: 1, sent: 0, retrying: 0 });
  });

  it('keeps a row held for a lease while it is being sent, so two workers never both send it', async () => {
    await resetDeliveries();
    await (await issueOne('Lease')).issue();
    const slow = fake([]);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    (slow.send as ReturnType<typeof vi.fn>).mockImplementation(async () => { await gate; return { kind: 'sent', messageId: 'slow' }; });
    const first = deliverDue(slow, { now: T0, baseUrl: BASE });
    await vi.waitFor(async () => expect((await deliveriesFor('pm')).at(-1)!.nextAttemptAt.getTime()).toBe(T0.getTime() + LEASE_MS));
    const other = fake([]);
    expect(await deliverDue(other, { now: later(1000), baseUrl: BASE })).toEqual({ sent: 0, skipped: 0, retrying: 0, failed: 0 });
    expect(other.calls).toHaveLength(0);
    release();
    expect((await first).sent).toBe(1);
  });
});

describe('email: the administrator\'s switch', () => {
  it('queues nothing and sends nothing while off, keeps what was waiting, and sends it when turned back on', async () => {
    await resetDeliveries();
    await (await issueOne('Before the switch')).issue();
    const waiting = (await deliveriesFor('pm')).at(-1)!;
    expect(waiting.status).toBe('pending');

    expect((await f.patch('ict', '/settings/email', { enabled: false })).status).toBe(200);
    const sender = fake([]);
    expect(await deliverDue(sender, { now: T0, baseUrl: BASE })).toEqual({ sent: 0, skipped: 0, retrying: 0, failed: 0 });
    expect(sender.calls).toHaveLength(0);

    const count = (await deliveriesFor('pm')).length;
    const during = await issueOne('While off');
    await during.issue();
    expect((await deliveriesFor('pm')).length).toBe(count);
    const inbox = (await f.get('pm', '/me/notifications?limit=50')).body.data.items as { entityId: string }[];
    expect(inbox.some((n) => n.entityId === during.id)).toBe(true);

    await f.patch('ict', '/settings/email', { enabled: true });
    expect(await deliverDue(sender, { now: T0, baseUrl: BASE })).toMatchObject({ sent: 1 });
  });

  it('is on or off for administrators only', async () => {
    expect((await f.patch('pm', '/settings/email', { enabled: false })).status).toBe(403);
  });
});
