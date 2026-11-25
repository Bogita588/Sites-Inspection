import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { alertPreferences, notificationDeliveries } from '../../src/database/schema/notifications.js';
import { sendMorningSummaries } from '../../src/features/alerts/index.js';
import { deliverDue } from '../../src/features/notifications/notifications.delivery.js';
import type { EmailSender, OutgoingEmail } from '../../src/infrastructure/email/email.types.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
const P = () => `/projects/${f.projectId}`;

beforeAll(async () => {
  f = await buildFixture();
  expect((await f.patch('ict', '/settings/email', { enabled: true })).status).toBe(200);
});

describe('how a person wants their emails grouped', () => {
  it('starts as one conversation per inspection, and can be changed to the other two', async () => {
    expect((await f.get('cow', '/me/email-preferences')).body.data).toEqual({ threadMode: 'inspection' });
    expect((await f.put('cow', '/me/email-preferences', { threadMode: 'project' })).body.data).toEqual({ threadMode: 'project' });
    expect((await f.get('cow', '/me/email-preferences')).body.data.threadMode).toBe('project');
    expect((await f.put('cow', '/me/email-preferences', { threadMode: 'separate' })).body.data.threadMode).toBe('separate');
  });

  it('refuses anything else, and belongs to the person alone', async () => {
    expect((await f.put('cow', '/me/email-preferences', { threadMode: 'weekly' })).status).toBe(400);
    expect((await f.put('cow', '/me/email-preferences', {})).status).toBe(400);
    expect((await f.get('pm', '/me/email-preferences')).body.data.threadMode).toBe('inspection');
  });
});

describe('the emails carry the grouping each person chose', () => {
  it('puts each person\'s emails of one inspection in the conversation they chose', async () => {
    const id = (await f.post('consultant', `${P()}/site-visits`, { startNow: false, scheduledAt: '2027-02-10T08:00:00+03:00', purpose: 'Check the trusses' })).body.data.id as string;
    await f.put('pm', '/me/email-preferences', { threadMode: 'inspection' });
    await f.put('cow', '/me/email-preferences', { threadMode: 'project' });
    await f.put('contractor', '/me/email-preferences', { threadMode: 'separate' });
    const sent: OutgoingEmail[] = [];
    const sender = { mode: 'google', send: vi.fn(async (email: OutgoingEmail) => { sent.push(email); return { kind: 'sent' as const, messageId: null }; }) } as unknown as EmailSender;
    await db.update(notificationDeliveries).set({ nextAttemptAt: new Date(Date.now() - 1000) });
    await deliverDue(sender, { baseUrl: 'https://app.test', now: new Date(Date.now() + 3_600_000) });
    const emailOf = async (who: string) => (await f.get(who, '/auth/me')).body.data.user.email as string;
    const byAddress = new Map(sent.map((email) => [email.to, email]));
    const pm = byAddress.get(await emailOf('pm'))!;
    const cow = byAddress.get(await emailOf('cow'))!;
    const contractor = byAddress.get(await emailOf('contractor'))!;
    expect(pm.subject).toMatch(/Inspection SV-/);
    expect(pm.references).toEqual([`<pcpc-v-${id}@app.test>`]);
    expect(cow.subject).toMatch(/Site Instruction Book$/);
    expect(cow.references?.[0]).toMatch(/^<pcpc-p-/);
    expect(contractor.subject).toMatch(/scheduled/);
    expect(contractor.references).toBeUndefined();
    for (const email of [pm, cow, contractor]) expect(email.messageId).toMatch(/^<pcpc-d-.+@app\.test>$/);
  });
});

describe('the summary email: weekly unless the person chose every morning', () => {
  it('is weekly by default, and can be set to daily', async () => {
    expect((await f.get('pm', '/me/alert-preferences')).body.data.summaryFrequency).toBe('weekly');
    expect((await f.put('pm', '/me/alert-preferences', { summaryFrequency: 'daily' })).body.data.summaryFrequency).toBe('daily');
    expect((await f.put('pm', '/me/alert-preferences', { summaryFrequency: 'hourly' })).status).toBe(400);
  });

  it('comes to a weekly person only when the last was a week ago, and to a daily person every morning', async () => {
    const now = new Date('2027-03-03T05:00:00Z');
    const threeDaysAgo = new Date(now.getTime() - 3 * 86_400_000);
    await f.put('consultant', '/me/alert-preferences', { summaryFrequency: 'weekly' });
    await f.put('pm', '/me/alert-preferences', { summaryFrequency: 'daily' });
    await db.update(alertPreferences).set({ lastSummaryAt: threeDaysAgo }).where(eq(alertPreferences.userId, f.ids['consultant']!));
    await db.update(alertPreferences).set({ lastSummaryAt: threeDaysAgo }).where(eq(alertPreferences.userId, f.ids['pm']!));
    await sendMorningSummaries(now);
    const last = async (who: string) => (await db.select().from(alertPreferences).where(eq(alertPreferences.userId, f.ids[who]!)))[0]!.lastSummaryAt!;
    expect((await last('consultant')).getTime()).toBe(threeDaysAgo.getTime());
    expect((await last('pm')).getTime()).toBe(now.getTime());
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
    await db.update(alertPreferences).set({ lastSummaryAt: weekAgo }).where(eq(alertPreferences.userId, f.ids['consultant']!));
    await sendMorningSummaries(new Date(now.getTime() + 0));
    expect((await last('consultant')).getTime()).toBe(now.getTime());
  });
});
