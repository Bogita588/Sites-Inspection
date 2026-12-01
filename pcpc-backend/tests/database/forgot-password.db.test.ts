import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/database/index.js';
import { withTransaction } from '../../src/database/transaction.js';
import { seedReferenceData } from '../../src/database/seeds/seed.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { organisations } from '../../src/database/schema/organisations.js';
import { users } from '../../src/database/schema/users.js';
import { eq } from 'drizzle-orm';
import { hashPassword, setAccountEmailSenderForTests } from '../../src/features/auth/index.js';
import { resetDatabase } from '../setup/db.js';

const PASSWORD = 'correct-horse-battery';
const ACTIVE_EMAIL = 'remembers-almost@pleng.test';
const INVITED_EMAIL = 'never-accepted@pleng.test';
const DISABLED_EMAIL = 'left-the-firm@pleng.test';
const CSRF = { 'x-csrf-protection': '1' };

const app = createApp();
const forgot = (email: string, caller = app) => request(caller).post('/api/v1/auth/forgot-password').set(CSRF).send({ email });
const login = (email: string, password: string) => request(app).post('/api/v1/auth/login').set(CSRF).send({ email, password });
const reset = (token: string, password: string) => request(app).post('/api/v1/auth/reset-password').set(CSRF).send({ token, password });

let activeUserId = '';

beforeAll(async () => {
  await withTransaction((tx) => seedReferenceData(tx));
});

beforeEach(async () => {
  await resetDatabase();
  const [organisation] = await db.insert(organisations).values({ name: 'PLENG', type: 'pleng' }).returning();
  const [active] = await db
    .insert(users)
    .values({ organisationId: organisation!.id, email: ACTIVE_EMAIL, passwordHash: await hashPassword(PASSWORD), fullName: 'Remembers Almost', status: 'active' })
    .returning();
  activeUserId = active!.id;
  await db.insert(users).values({ organisationId: organisation!.id, email: INVITED_EMAIL, passwordHash: null, fullName: 'Never Accepted', status: 'invited' });
  await db.insert(users).values({ organisationId: organisation!.id, email: DISABLED_EMAIL, passwordHash: await hashPassword(PASSWORD), fullName: 'Left The Firm', status: 'disabled' });
});

describe('forgot password (self-service)', () => {
  it('answers the same way for an account that exists and one that does not, so nobody outside can tell which addresses are registered', async () => {
    const known = await forgot(ACTIVE_EMAIL);
    const unknown = await forgot('nobody-here@pleng.test');
    expect(known.status).toBe(unknown.status);
    expect(known.body).toEqual(unknown.body);
  });

  it('answers the same way for an invited or a disabled account too, and sends nothing for either', async () => {
    const sent: { to: string }[] = [];
    setAccountEmailSenderForTests({ mode: 'mailgun', send: async (email: { to: string }) => { sent.push(email); return { kind: 'sent' as const, messageId: 'm' }; } });
    try {
      const invited = await forgot(INVITED_EMAIL);
      const disabled = await forgot(DISABLED_EMAIL);
      expect(invited.status).toBe(202);
      expect(disabled.status).toBe(202);
      expect(sent).toHaveLength(0);
    } finally {
      setAccountEmailSenderForTests();
    }
  });

  it('emails a one-time link to an active account that can actually be used to set a new password, signing out every device', async () => {
    const sent: { to: string; text: string }[] = [];
    setAccountEmailSenderForTests({ mode: 'mailgun', send: async (email: { to: string; text: string }) => { sent.push(email); return { kind: 'sent' as const, messageId: 'm' }; } });
    const oldSession = await login(ACTIVE_EMAIL, PASSWORD);
    const oldCookies = ((oldSession.headers['set-cookie'] as string[] | undefined) ?? []).map((c) => c.split(';')[0] ?? '');
    try {
      const response = await forgot(ACTIVE_EMAIL);
      expect(response.status).toBe(202);
      expect(sent).toHaveLength(1);
      expect(sent[0]!.to).toBe(ACTIVE_EMAIL);
      const token = /\/reset-password\?token=([^\s"<]+)/.exec(sent[0]!.text)?.[1];
      expect(token).toBeTruthy();

      expect((await reset(decodeURIComponent(token!), 'a-brand-new-password-1')).status).toBe(200);
      // The link works once.
      expect((await reset(decodeURIComponent(token!), 'another-password-2')).status).toBe(401);
      // The old password no longer works, and the session that was active before the reset cannot refresh (its access
      // token keeps working until it naturally expires, same as every other sign-out in this app).
      expect((await login(ACTIVE_EMAIL, PASSWORD)).status).toBe(401);
      expect((await request(app).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', oldCookies)).status).toBe(401);
      expect((await login(ACTIVE_EMAIL, 'a-brand-new-password-1')).status).toBe(200);
    } finally {
      setAccountEmailSenderForTests();
    }
  });

  it('never sends an email, and still answers 202, when no account-email sender is configured', async () => {
    const response = await forgot(ACTIVE_EMAIL);
    expect(response.status).toBe(202);
  });

  it('records the request on the account, with the account itself as the actor, not an administrator', async () => {
    setAccountEmailSenderForTests({ mode: 'mailgun', send: async () => ({ kind: 'sent' as const, messageId: 'm' }) });
    try {
      expect((await forgot(ACTIVE_EMAIL)).status).toBe(202);
      const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.action, 'auth.password_reset_requested'));
      expect(entry?.entityId).toBe(activeUserId);
      expect(entry?.actorUserId).toBe(activeUserId);
    } finally {
      setAccountEmailSenderForTests();
    }
  });

  it('rejects a request with no CSRF header', async () => {
    const response = await request(app).post('/api/v1/auth/forgot-password').send({ email: ACTIVE_EMAIL });
    expect(response.status).toBe(403);
  });

  it('is rate-limited: every call counts, because the answer is always "success"', async () => {
    const isolated = createApp();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i += 1) statuses.push((await forgot(ACTIVE_EMAIL, isolated)).status);
    expect(statuses.slice(0, 10).every((status) => status === 202)).toBe(true);
    expect(statuses).toContain(429);
  });
});
