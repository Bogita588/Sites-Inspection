import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/database/index.js';
import { withTransaction } from '../../src/database/transaction.js';
import { seedReferenceData } from '../../src/database/seeds/seed.js';
import { organisations } from '../../src/database/schema/organisations.js';
import { refreshTokens } from '../../src/database/schema/auth.js';
import { users } from '../../src/database/schema/users.js';
import { hashPassword } from '../../src/features/auth/index.js';
import { resetDatabase } from '../setup/db.js';

const PASSWORD = 'correct-horse-battery';
const EMAIL = 'engineer@pleng.test';
const CSRF = { 'x-csrf-protection': '1' };

const app = createApp();

function cookiesFrom(response: request.Response): string[] {
  const header = response.headers['set-cookie'] as string[] | string | undefined;
  const list = Array.isArray(header) ? header : header ? [header] : [];
  return list.map((cookie) => cookie.split(';')[0] ?? '').filter(Boolean);
}

function login(password = PASSWORD) {
  return request(app).post('/api/v1/auth/login').set(CSRF).send({ email: EMAIL, password });
}

let userId = '';

beforeAll(async () => {
  await withTransaction((tx) => seedReferenceData(tx));
});

beforeEach(async () => {
  await resetDatabase();
  const [organisation] = await db.insert(organisations).values({ name: 'PLENG', type: 'pleng' }).returning();
  const [user] = await db
    .insert(users)
    .values({
      organisationId: organisation!.id,
      email: EMAIL,
      passwordHash: await hashPassword(PASSWORD),
      fullName: 'Test Engineer',
      status: 'active',
    })
    .returning();
  userId = user!.id;
});

describe('auth', () => {
  it('rejects a wrong password with 401 and sets no cookies', async () => {
    const response = await login('wrong-password-123');
    expect(response.status).toBe(401);
    expect(cookiesFrom(response)).toHaveLength(0);
  });

  it('logs in with HttpOnly cookies and returns the profile without secrets', async () => {
    const response = await login();
    expect(response.status).toBe(200);
    const raw = (response.headers['set-cookie'] as unknown as string[]).join('\n');
    expect(raw).toMatch(/pcpc_at=.*HttpOnly/);
    expect(raw).toMatch(/pcpc_rt=.*HttpOnly/);

    const me = await request(app).get('/api/v1/auth/me').set('Cookie', cookiesFrom(response));
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe(EMAIL);
    expect(JSON.stringify(me.body)).not.toMatch(/password/i);
  });

  it('requires authentication for /me', async () => {
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
  });

  it('rejects mutating requests without the CSRF header', async () => {
    const response = await request(app).post('/api/v1/auth/login').send({ email: EMAIL, password: PASSWORD });
    expect(response.status).toBe(403);
  });

  it('rotates refresh tokens and revokes the family when an old token is reused', async () => {
    const first = await login();
    const oldCookies = cookiesFrom(first);

    const rotated = await request(app).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', oldCookies);
    expect(rotated.status).toBe(200);
    const newCookies = cookiesFrom(rotated);
    expect(newCookies.find((c) => c.startsWith('pcpc_rt='))).not.toEqual(oldCookies.find((c) => c.startsWith('pcpc_rt=')));

    const replay = await request(app).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', oldCookies);
    expect(replay.status).toBe(401);

    // The reuse killed the whole family, including the newest token.
    const afterTheft = await request(app).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', newCookies);
    expect(afterTheft.status).toBe(401);
  });

  it('logout ends the session', async () => {
    const cookies = cookiesFrom(await login());
    const out = await request(app).post('/api/v1/auth/logout').set(CSRF).set('Cookie', cookies);
    expect(out.status).toBe(200);
    const refresh = await request(app).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookies);
    expect(refresh.status).toBe(401);
  });

  it('stops honouring a valid access token once the user is disabled', async () => {
    const cookies = cookiesFrom(await login());
    await db.update(users).set({ status: 'disabled' }).where(eq(users.id, userId));
    expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookies)).status).toBe(401);
  });

  it('locks the account after 5 failed logins, even with the right password', async () => {
    for (let i = 0; i < 5; i += 1) expect((await login('wrong-password-123')).status).toBe(401);
    expect((await login()).status).toBe(401);
  });

  it('does not let signed-out page loads use up the sign-in budget', async () => {
    // Every visit to the sign-in page makes a refresh call that fails by design.
    for (let i = 0; i < 40; i += 1) {
      const response = await request(app).post('/api/v1/auth/refresh').set(CSRF);
      expect(response.status).toBe(401);
    }
    expect((await login()).status).toBe(200);
  });

  it('still limits repeated failed sign-ins from one address', async () => {
    // Its own app, so exhausting this limiter cannot leak into the other tests.
    const isolated = createApp();
    const statuses: number[] = [];
    for (let i = 0; i < 32; i += 1) {
      const response = await request(isolated).post('/api/v1/auth/login').set(CSRF).send({ email: EMAIL, password: 'wrong-password-123' });
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 5).every((status) => status === 401)).toBe(true);
    expect(statuses).toContain(429);
  });

  it('stores only a hash of the refresh token', async () => {
    const cookies = cookiesFrom(await login());
    const raw = (cookies.find((c) => c.startsWith('pcpc_rt=')) ?? '').split('=')[1] ?? '';
    const rows = await db.select().from(refreshTokens);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).not.toBe(raw);
    expect(rows[0]?.tokenHash).toHaveLength(64);
  });
});
