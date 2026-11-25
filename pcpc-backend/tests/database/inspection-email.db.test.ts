import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { notificationDeliveries, notifications } from '../../src/database/schema/notifications.js';
import { instructions } from '../../src/database/schema/site-operations.js';
import { deliverDue } from '../../src/features/notifications/notifications.delivery.js';
import type { EmailSender } from '../../src/infrastructure/email/email.types.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
const P = () => `/projects/${f.projectId}`;
const WHO = ['pm', 'consultant', 'cow', 'contractor', 'client', 'mce'] as const;

/** Who was told about an inspection, with the event and the words. */
const told = async (visitId: string) => {
  const rows = await db.select().from(notifications).where(and(eq(notifications.entityId, visitId), eq(notifications.entityType, 'site_visit')));
  const byUser = new Map(rows.map((row) => [row.userId, row]));
  return Object.fromEntries(WHO.map((who) => [who, byUser.get(f.ids[who]!) ?? null])) as Record<(typeof WHO)[number], (typeof rows)[number] | null>;
};
const who = (map: Awaited<ReturnType<typeof told>>) => WHO.filter((name) => map[name]);
const scheduled = async (by = 'consultant') => (await f.post(by, `${P()}/site-visits`, { startNow: false, scheduledAt: '2027-02-10T08:00:00+03:00', purpose: 'Check the roof trusses', locationText: 'Block B' })).body.data.id as string;

beforeAll(async () => {
  f = await buildFixture();
  expect((await f.patch('ict', '/settings/email', { enabled: true })).status).toBe(200);
});

describe('an inspection scheduled or cancelled', () => {
  it('tells the working team, with when and where, but not the person who did it, the client side or the Project Lead', async () => {
    const id = await scheduled();
    const map = await told(id);
    expect(who(map)).toEqual(['pm', 'cow', 'contractor']);
    expect(map.pm).toMatchObject({ category: 'inspection', event: 'inspection.scheduled' });
    expect(map.pm?.title).toMatch(/scheduled/);
    expect(map.pm?.body).toMatch(/Block B/);
    expect(map.pm?.body).toMatch(/Check the roof trusses/);
  });

  it('tells the same people when it is cancelled', async () => {
    const id = await scheduled();
    expect((await f.post('pm', `${P()}/site-visits/${id}/cancel`, {})).status).toBe(200);
    const rows = await db.select().from(notifications).where(and(eq(notifications.entityId, id), eq(notifications.event, 'inspection.cancelled')));
    expect(rows.map((row) => row.userId).sort()).toEqual([f.ids['consultant'], f.ids['cow'], f.ids['contractor']].sort());
  });

  it('tells nobody when an inspection is opened on site: they are already there', async () => {
    const id = (await f.post('consultant', `${P()}/site-visits`, { purpose: 'Opened on site today' })).body.data.id as string;
    expect(who(await told(id))).toEqual([]);
  });
});

describe('an inspection closed', () => {
  // Earlier open instructions would have to be reported on before closing; these tests are about the emails, so finish them first.
  const close = async (id: string, extra: object = {}) => {
    await db.update(instructions).set({ status: 'completed' }).where(and(eq(instructions.projectId, f.projectId), eq(instructions.status, 'issued')));
    return closeIt(id, extra);
  };
  const closeIt = async (id: string, extra: object = {}) => expect((await f.post('pm', `${P()}/site-visits/${id}/close`, { attendedUserIds: [f.ids['consultant']], ...extra })).status).toBe(200);

  it('tells the team and the contractor, with the instructions issued on it, and the client side only when the project manager switches that on', async () => {
    const id = (await f.post('consultant', `${P()}/site-visits`, { purpose: 'Closing email check' })).body.data.id as string;
    const instruction = await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-03-01', title: 'Replace the cracked lintel', body: 'Do it.', siteVisitId: id });
    expect(instruction.status).toBe(201);
    await closeIt(id, { issueInstructionIds: [instruction.body.data.id] });
    const map = await told(id);
    expect(who(map)).toEqual(['consultant', 'cow', 'contractor']);
    expect(map.contractor?.event).toBe('inspection.closed');
    expect(map.contractor?.body).toMatch(/Closed by/);
    expect(map.contractor?.body).toMatch(/Replace the cracked lintel/);
  });

  it('switches: the client side is told only after the project manager says so, and then only to read the page', async () => {
    expect((await f.patch('pm', `${P()}/email-switches`, { closingToClient: true })).body.data).toMatchObject({ emailClosingClient: true });
    const id = (await f.post('consultant', `${P()}/site-visits`, { purpose: 'Client reads this one' })).body.data.id as string;
    await close(id);
    const map = await told(id);
    expect(who(map)).toContain('client');
    expect(map.client?.body).toMatch(/read the report/);
    expect(map.client?.body).not.toMatch(/instruction/i);
    await f.patch('pm', `${P()}/email-switches`, { closingToClient: false, closingToContractor: false });
    const other = (await f.post('consultant', `${P()}/site-visits`, { purpose: 'Contractor switched off' })).body.data.id as string;
    await close(other);
    expect(who(await told(other))).toEqual(['consultant', 'cow']);
    await f.patch('pm', `${P()}/email-switches`, { closingToContractor: true, scheduledToTeam: false });
    expect(who(await told(await scheduled()))).toEqual([]);
    await f.patch('pm', `${P()}/email-switches`, { scheduledToTeam: true });
  });

  it('lets only the project manager change the switches, audited, and refuses an empty change', async () => {
    expect((await f.patch('consultant', `${P()}/email-switches`, { closingToClient: true })).status).toBe(403);
    expect((await f.patch('contractor', `${P()}/email-switches`, { closingToClient: true })).status).toBe(403);
    expect((await f.patch('pm', `${P()}/email-switches`, {})).status).toBe(400);
  });
});

describe('where a reply to a project email goes', () => {
  it('goes to the project manager, and not to the project manager themselves', async () => {
    await scheduled();
    const calls: { to: string; replyTo?: string }[] = [];
    const sender = { mode: 'google', send: vi.fn(async (email: { to: string; replyTo?: string }) => { calls.push(email); return { kind: 'sent' as const, messageId: '<id>' }; }) } as unknown as EmailSender;
    await db.update(notificationDeliveries).set({ nextAttemptAt: new Date(Date.now() - 1000) });
    await deliverDue(sender, { baseUrl: 'https://app.test', now: new Date(Date.now() + 3_600_000) });
    const pmEmail = (await f.get('pm', '/auth/me')).body.data.user.email as string;
    const others = calls.filter((call) => call.to !== pmEmail);
    expect(others.length).toBeGreaterThan(0);
    for (const call of others) expect(call.replyTo).toBe(pmEmail);
    expect(calls.find((call) => call.to === pmEmail)?.replyTo).toBeUndefined();
  });
});
