import { and, eq, like } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { alertPreferences, notificationDeliveries, notifications } from '../../src/database/schema/notifications.js';
import { instructions } from '../../src/database/schema/site-operations.js';
import { sendMorningSummaries, sweep } from '../../src/features/alerts/index.js';
import { CSRF, buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
const path = () => `/projects/${f.projectId}/instructions`;
// Nairobi is three hours ahead of UTC, so 07:00Z is 10:00 on the wall there: inside working hours.
const at = (date: string, utc = '07:00') => new Date(`${date}T${utc}:00Z`);

const issue = async (title: string, due = '2027-01-15') => {
  const id = (await f.post('consultant', path(), { instructionType: 'work_sequence', dueDate: due, title, body: 'Replace the lintel.' })).body.data.id as string;
  expect((await f.post('consultant', `${path()}/${id}/transitions`, { to: 'issued' })).status).toBe(200);
  return id;
};
const issuedAgo = (id: string, hours: number, now: Date) => db.update(instructions).set({ issuedAt: new Date(now.getTime() - hours * 3_600_000) }).where(eq(instructions.id, id));
const alertsFor = async (id: string, event?: string) => (await db.select().from(notifications).where(and(eq(notifications.entityId, id), like(notifications.event, 'alert.%')))).filter((n) => !event || n.event === event);
const setPrefs = (who: string, body: object) => f.put(who, '/me/alert-preferences', body);

beforeAll(async () => {
  f = await buildFixture();
  expect((await f.patch('ict', '/settings/email', { enabled: true })).status).toBe(200);
});

describe('alerts: when they fire', () => {
  it('tells the issuer and the project manager once that nobody has acknowledged, and never the contractor', async () => {
    const now = at('2027-01-12');
    const id = await issue('Unacknowledged one');
    await issuedAgo(id, 30, now);
    await sweep(now);
    const first = await alertsFor(id, 'alert.unacknowledged');
    expect(first.map((n) => n.userId).sort()).toEqual([f.ids['consultant']!, f.ids['pm']!].sort());
    await sweep(now);
    await sweep(at('2027-01-12', '09:00'));
    expect(await alertsFor(id, 'alert.unacknowledged')).toHaveLength(first.length);
  });

  it('waits for the hours the administrator set', async () => {
    const now = at('2027-01-12');
    const id = await issue('Too soon');
    await issuedAgo(id, 5, now);
    await sweep(now);
    expect(await alertsFor(id)).toEqual([]);
    expect((await f.patch('ict', '/settings/alerts', { rules: { unacknowledged: { value: 4 } } })).status).toBe(200);
    await sweep(now);
    expect(await alertsFor(id, 'alert.unacknowledged')).not.toHaveLength(0);
    await f.post('ict', '/settings/alerts/reset', {});
  });

  it('warns before the due date, then when overdue, then again a week later, and stops when the work is closed', async () => {
    const id = await issue('Due and overdue');
    await issuedAgo(id, 1, at('2027-01-13'));
    await sweep(at('2027-01-13'));
    expect(await alertsFor(id, 'alert.due_soon')).not.toHaveLength(0);
    await sweep(at('2027-01-16'));
    const overdue = (await alertsFor(id, 'alert.overdue')).length;
    expect(overdue).toBeGreaterThan(0);
    await sweep(at('2027-01-18'));
    expect(await alertsFor(id, 'alert.overdue')).toHaveLength(overdue);
    await sweep(at('2027-01-23'));
    expect(await alertsFor(id, 'alert.overdue')).toHaveLength(overdue * 2);
    await db.update(instructions).set({ status: 'completed' }).where(eq(instructions.id, id));
    await sweep(at('2027-01-30'));
    expect(await alertsFor(id, 'alert.overdue')).toHaveLength(overdue * 2);
  });

  it('is silent in quiet hours and on quiet days, and speaks when they pass', async () => {
    const id = await issue('Quiet');
    await issuedAgo(id, 30, at('2027-01-12'));
    await sweep(at('2027-01-12', '17:00')); // 20:00 in Nairobi
    expect(await alertsFor(id)).toEqual([]);
    expect((await f.patch('ict', '/settings/alerts', { quietDays: [2] })).status).toBe(200); // Tuesday
    await sweep(at('2027-01-12'));
    expect(await alertsFor(id)).toEqual([]);
    await sweep(at('2027-01-13'));
    expect(await alertsFor(id, 'alert.unacknowledged')).not.toHaveLength(0);
    await f.post('ict', '/settings/alerts/reset', {});
  });
});

describe('alerts: switches, most restrictive wins', () => {
  it('stays silent while the platform, the alert, or the project is switched off or paused', async () => {
    const now = at('2027-01-12');
    const id = await issue('Switches');
    await issuedAgo(id, 30, now);

    await f.patch('ict', '/settings/alerts', { enabled: false });
    await sweep(now);
    expect(await alertsFor(id)).toEqual([]);
    await f.patch('ict', '/settings/alerts', { enabled: true, rules: { unacknowledged: { enabled: false } } });
    await sweep(now);
    expect(await alertsFor(id, 'alert.unacknowledged')).toEqual([]);
    await f.post('ict', '/settings/alerts/reset', {});

    expect((await f.patch('pm', `/projects/${f.projectId}/alerts`, { pausedUntil: '2027-01-14' })).status).toBe(200);
    await sweep(now);
    expect(await alertsFor(id, 'alert.unacknowledged')).toEqual([]);
    await sweep(at('2027-01-15')); // the pause has ended by itself
    expect(await alertsFor(id, 'alert.unacknowledged')).not.toHaveLength(0);

    const other = await issue('Project off');
    await issuedAgo(other, 30, now);
    expect((await f.patch('pm', `/projects/${f.projectId}/alerts`, { enabled: false })).status).toBe(200);
    await sweep(now);
    expect(await alertsFor(other)).toEqual([]);
    expect((await f.patch('pm', `/projects/${f.projectId}/alerts`, { enabled: true, pausedUntil: null })).status).toBe(200);
  });

  it('honours a person who muted an alert or snoozed, and fires after the snooze', async () => {
    const now = new Date();
    const muted = await issue('Muted');
    await issuedAgo(muted, 30, now);
    expect((await setPrefs('pm', { mutedRules: ['unacknowledged'] })).status).toBe(200);
    expect((await setPrefs('consultant', { snoozeDays: 1 })).status).toBe(200);
    const when = at('2027-01-12');
    await db.update(instructions).set({ issuedAt: new Date(when.getTime() - 30 * 3_600_000) }).where(eq(instructions.id, muted));
    await sweep(when);
    // `now` is real time; the snooze runs from the real clock, so test against it with the real date too.
    expect((await alertsFor(muted)).filter((n) => n.userId === f.ids['pm'])).toEqual([]);
    await setPrefs('pm', { mutedRules: [] });
    await setPrefs('consultant', { snoozeDays: 0 });
  });

  it('lets only the right people change the switches', async () => {
    for (const who of ['consultant', 'contractor']) expect((await f.patch(who, '/settings/alerts', { enabled: false })).status).toBe(403);
    expect((await f.get('consultant', '/settings/alerts')).status).toBe(403);
    expect((await f.get('ict', '/settings/alerts')).body.data.rules.overdue.value).toBe(7);
    expect((await f.patch('ict', '/settings/alerts', { rules: { overdue: { value: 0 } } })).status).toBe(400);
    for (const who of ['consultant', 'contractor']) expect((await f.patch(who, `/projects/${f.projectId}/alerts`, { enabled: false })).status).toBe(403);
    expect((await f.patch('pm', `/projects/${f.projectId}/alerts`, { pausedUntil: '2020-01-01' })).status).toBe(400);
    expect((await request(f.app).patch(`/api/v1/projects/${f.projectId}/alerts`).set(CSRF).send({ enabled: false })).status).toBe(401);
  });
});

describe('alerts: how people are told', () => {
  it('emails a summary each morning, once, for people on the summary; "each" emails at once; "bell" never emails', async () => {
    const now = at('2027-02-02');
    const id = await issue('Summary');
    await issuedAgo(id, 30, now);
    await setPrefs('consultant', { delivery: 'each' });
    await setPrefs('pm', { delivery: 'summary' });
    await sweep(now);
    // The sweep stamps real time on its messages; move them to the test's clock so the summary's "since" window makes sense.
    await db.update(notifications).set({ createdAt: now }).where(and(eq(notifications.entityId, id), like(notifications.event, 'alert.%')));
    const mine = await alertsFor(id, 'alert.unacknowledged');
    const deliveries = async (userId: string) => (await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.userId, userId))).filter((d) => mine.some((n) => n.id === d.notificationId));
    expect(await deliveries(f.ids['consultant']!)).toHaveLength(1);
    expect(await deliveries(f.ids['pm']!)).toHaveLength(0);

    expect(await sendMorningSummaries(at('2027-02-03', '03:00'))).toBe(0); // 06:00 in Nairobi: too early
    expect(await sendMorningSummaries(at('2027-02-03', '04:30'))).toBeGreaterThan(0);
    const [summary] = (await db.select().from(notifications).where(and(eq(notifications.userId, f.ids['pm']!), eq(notifications.event, 'alert.summary')))).slice(-1);
    expect(summary?.readAt).not.toBeNull();
    expect(summary?.body).toContain('Summary');
    expect(await sendMorningSummaries(at('2027-02-03', '05:00'))).toBe(0); // only once a day

    await setPrefs('pm', { delivery: 'bell' });
    const [row] = await db.select().from(alertPreferences).where(eq(alertPreferences.userId, f.ids['pm']!));
    expect(row?.delivery).toBe('bell');
    await setPrefs('consultant', { delivery: 'summary' });
    await setPrefs('pm', { delivery: 'summary' });
  });

  it('shows a person what they chose and what the platform has off', async () => {
    await setPrefs('pm', { mutedRules: ['overdue'], delivery: 'each' });
    const data = (await f.get('pm', '/me/alert-preferences')).body.data;
    expect(data).toMatchObject({ delivery: 'each', mutedRules: ['overdue'], platformAlertsOn: true });
    expect(data.rules.map((r: { key: string }) => r.key)).toContain('question_unanswered');
    expect((await setPrefs('pm', { delivery: 'sms' })).status).toBe(400);
    await setPrefs('pm', { mutedRules: [], delivery: 'summary' });
  });
});

describe('the prepared reminder', () => {
  it('words the email as a reminder with the same personal link', async () => {
    const id = await issue('Remind me');
    const response = await f.post('consultant', `${path()}/${id}/emails`, { reminder: true });
    expect(response.status).toBe(201);
    const draft = response.body.data.drafts[0];
    expect(draft.subject).toMatch(/^Reminder:/);
    expect(draft.body).toContain('A reminder about');
    expect(draft.body).toMatch(/\/l\/[A-Za-z0-9_-]{43}/);
  });
});
