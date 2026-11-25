import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { isEmailEnabled } from '../../src/features/settings/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
beforeAll(async () => {
  fx = await buildFixture();
});

describe('the email on/off switch', () => {
  it('is OFF until an administrator turns it on', async () => {
    const response = await fx.get('ict', '/settings');
    expect(response.status).toBe(200);
    expect(response.body.data.email.enabled).toBe(false);
    expect(await isEmailEnabled()).toBe(false);
  });

  it('can be turned on by the administrator, and stays on', async () => {
    const response = await fx.patch('ict', '/settings/email', { enabled: true });
    expect(response.status).toBe(200);
    expect(response.body.data.email.enabled).toBe(true);
    expect(response.body.data.email.updatedBy).toBe(fx.ids['ict']);
    expect(await isEmailEnabled()).toBe(true);
    expect((await fx.get('ict', '/settings')).body.data.email.enabled).toBe(true);
  });

  it('can be turned off again', async () => {
    expect((await fx.patch('ict', '/settings/email', { enabled: false })).body.data.email.enabled).toBe(false);
    expect(await isEmailEnabled()).toBe(false);
  });

  it('is audited every time, with before and after, even when the value did not change', async () => {
    await fx.patch('ict', '/settings/email', { enabled: false });
    const entries = await db.select().from(auditLogs).where(and(eq(auditLogs.action, 'settings.email_changed'), eq(auditLogs.actorUserId, fx.ids['ict']!)));
    expect(entries).toHaveLength(3);
    const states = entries.map((entry) => [(entry.previousValue as { enabled: boolean }).enabled, (entry.newValue as { enabled: boolean }).enabled].join('->')).sort();
    expect(states).toEqual(['false->false', 'false->true', 'true->false']);
  });

  it('belongs to the administrator alone: nobody else may even read it', async () => {
    for (const who of ['pm', 'consultant', 'mce', 'cow', 'contractor', 'client']) {
      expect((await fx.get(who, '/settings')).status, `${who} read`).toBe(403);
      expect((await fx.patch(who, '/settings/email', { enabled: true })).status, `${who} change`).toBe(403);
    }
    expect(await isEmailEnabled()).toBe(false);
  });

  it('needs a signed-in user, and a real true or false', async () => {
    expect((await request(fx.app).get('/api/v1/settings')).status).toBe(401);
    expect((await fx.patch('ict', '/settings/email', { enabled: 'yes' })).status).toBe(400);
    expect((await fx.patch('ict', '/settings/email', {})).status).toBe(400);
  });
});

describe('the email sender settings', () => {
  it('start with no choice, and show which services are set up on the server', async () => {
    const email = (await fx.get('ict', '/settings')).body.data.email;
    expect(email).toMatchObject({ provider: null, fromName: '', replyToFallback: '' });
    expect(email.available).toEqual({ google: false, mailgun: false });
    expect(email.active).toBeNull();
  });

  it('save the sender name and the fallback reply address, audited, one part at a time', async () => {
    const response = await fx.patch('ict', '/settings/email-sender', { fromName: 'PCPC (PLENG)', replyToFallback: 'ict_team@pleng.net' });
    expect(response.status).toBe(200);
    expect(response.body.data.email).toMatchObject({ fromName: 'PCPC (PLENG)', replyToFallback: 'ict_team@pleng.net' });
    expect((await fx.patch('ict', '/settings/email-sender', { fromName: 'PLENG' })).body.data.email).toMatchObject({ fromName: 'PLENG', replyToFallback: 'ict_team@pleng.net' });
    const entries = await db.select().from(auditLogs).where(and(eq(auditLogs.action, 'settings.email_sender_changed'), eq(auditLogs.actorUserId, fx.ids['ict']!)));
    expect(entries).toHaveLength(2);
  });

  it('refuse a mail service that is not set up on the server, a bad address, and an empty change', async () => {
    expect((await fx.patch('ict', '/settings/email-sender', { provider: 'google' })).status).toBe(409);
    expect((await fx.patch('ict', '/settings/email-sender', { replyToFallback: 'not an address' })).status).toBe(400);
    expect((await fx.patch('ict', '/settings/email-sender', {})).status).toBe(400);
  });

  it('belong to the administrator: others cannot change them', async () => {
    expect((await fx.patch('pm', '/settings/email-sender', { fromName: 'X' })).status).toBe(403);
  });

});
