import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { setAccountEmailSenderForTests } from '../../src/features/auth/index.js';
import { buildFixture, CSRF, type Cookies, type Fixture } from '../setup/fixture.js';

let f: Fixture;
let orgId = '';
let newUserId = '';
let inviteToken = '';

const NEW_EMAIL = 'newcomer@buildco.test';
const NEW_PASSWORD = 'brand-new-password-1';

const login = (email: string, password: string) => request(f.app).post('/api/v1/auth/login').set(CSRF).send({ email, password });
const cookiesOf = (response: request.Response): Cookies =>
  ((response.headers['set-cookie'] as string[] | undefined) ?? []).map((cookie) => cookie.split(';')[0] ?? '');

beforeAll(async () => {
  f = await buildFixture();
});

describe('organisations', () => {
  it('lets only an administrator create organisations, with unique names', async () => {
    expect((await f.post('consultant', '/organisations', { name: 'Nope Ltd', type: 'contractor' })).status).toBe(403);
    const created = await f.post('ict', '/organisations', { name: 'NewCo Builders', type: 'contractor', contactEmail: 'info@newco.test' });
    expect(created.status).toBe(201);
    expect(created.body.data).not.toHaveProperty('deletedAt');
    orgId = created.body.data.id as string;
    expect((await f.post('ict', '/organisations', { name: 'newco builders', type: 'contractor' })).status).toBe(409);
    expect((await f.get('ict', '/organisations?type=contractor')).body.data.length).toBeGreaterThanOrEqual(2);
  });
});

describe('inviting people', () => {
  it('creates an invited user with a one-time token and no password', async () => {
    expect((await f.post('consultant', '/users', { organisationId: orgId, email: NEW_EMAIL, fullName: 'New Comer' })).status).toBe(403);
    const created = await f.post('ict', '/users', { organisationId: orgId, email: 'NewComer@BuildCo.test', fullName: 'New Comer' });
    expect(created.status).toBe(201);
    expect(created.body.data.user).toMatchObject({ email: NEW_EMAIL, status: 'invited', hasPassword: false, organisationName: 'NewCo Builders' });
    expect(JSON.stringify(created.body.data.user)).not.toMatch(/passwordHash|password_hash/);
    expect(typeof created.body.data.invite.token).toBe('string');
    newUserId = created.body.data.user.id as string;
    inviteToken = created.body.data.invite.token as string;
    expect((await f.post('ict', '/users', { organisationId: orgId, email: NEW_EMAIL, fullName: 'Duplicate' })).status).toBe(409);
    expect((await login(NEW_EMAIL, NEW_PASSWORD)).status).toBe(401);
  });

  it('accepts the invitation once, with a strong password', async () => {
    const accept = (token: string, password: string) => request(f.app).post('/api/v1/auth/accept-invite').set(CSRF).send({ token, password });
    expect((await accept(inviteToken, 'short')).status).toBe(400);
    expect((await accept('x'.repeat(30), NEW_PASSWORD)).status).toBe(401);
    expect((await accept(inviteToken, NEW_PASSWORD)).status).toBe(200);
    expect((await accept(inviteToken, NEW_PASSWORD)).status).toBe(401);

    const signedIn = await login(NEW_EMAIL, NEW_PASSWORD);
    expect(signedIn.status).toBe(200);
    const me = await request(f.app).get('/api/v1/auth/me').set('Cookie', cookiesOf(signedIn));
    expect(me.body.data.user.email).toBe(NEW_EMAIL);
  });

  it('lists users without any password data, for administrators only', async () => {
    const list = await f.get('ict', '/users');
    expect(list.status).toBe(200);
    expect(JSON.stringify(list.body)).not.toMatch(/passwordHash|password_hash/);
    expect(list.body.data.some((u: { email: string }) => u.email === NEW_EMAIL)).toBe(true);
    expect((await f.get('consultant', '/users')).status).toBe(403);
  });
});

describe('account emails', () => {
  const sent: { to: string; text: string }[] = [];
  const sender = { mode: 'mailgun' as const, send: async (email: { to: string; text: string }) => { sent.push(email); return { kind: 'sent' as const, messageId: 'm' }; } };

  it('emails a reset link when account email is set up, whatever the project email switch says, and still returns the link', async () => {
    setAccountEmailSenderForTests(sender);
    try {
      const issued = await f.post('ict', `/users/${newUserId}/password-reset`);
      expect(issued.status).toBe(201);
      expect(issued.body.data.emailed).toBe(true);
      expect(sent).toHaveLength(1);
      expect(sent[0]!.to).toBe(NEW_EMAIL);
      expect(sent[0]!.text).toContain(`/reset-password?token=${encodeURIComponent(issued.body.data.token as string)}`);
    } finally {
      setAccountEmailSenderForTests();
    }
  });

  it('says it was not emailed when no account email is set up, so the administrator passes the link on', async () => {
    const issued = await f.post('ict', `/users/${newUserId}/password-reset`);
    expect(issued.status).toBe(201);
    expect(issued.body.data.emailed).toBe(false);
    expect(typeof issued.body.data.token).toBe('string');
  });
});

describe('disabling and resetting', () => {
  it('disables a user and cuts off every session immediately', async () => {
    const signedIn = await login(NEW_EMAIL, NEW_PASSWORD);
    const cookies = cookiesOf(signedIn);
    expect((await f.patch('ict', `/users/${f.ids['ict']}/status`, { status: 'disabled' })).status).toBe(400);

    const disabled = await f.patch('ict', `/users/${newUserId}/status`, { status: 'disabled' });
    expect(disabled.status).toBe(200);
    expect(disabled.body.data.status).toBe('disabled');
    expect((await request(f.app).get('/api/v1/auth/me').set('Cookie', cookies)).status).toBe(401);
    expect((await request(f.app).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookies)).status).toBe(401);
    expect((await login(NEW_EMAIL, NEW_PASSWORD)).status).toBe(401);
    expect((await f.patch('ict', `/users/${newUserId}/status`, { status: 'disabled' })).status).toBe(409);
    expect((await f.patch('ict', `/users/${newUserId}/status`, { status: 'active' })).status).toBe(200);
  });

  it('resets a password with a one-time token and signs the person out everywhere', async () => {
    const oldSession = cookiesOf(await login(NEW_EMAIL, NEW_PASSWORD));
    const issued = await f.post('ict', `/users/${newUserId}/password-reset`);
    expect(issued.status).toBe(201);
    const token = issued.body.data.token as string;
    const reset = (password: string) => request(f.app).post('/api/v1/auth/reset-password').set(CSRF).send({ token, password });

    expect((await reset('another-new-password-2')).status).toBe(200);
    expect((await reset('another-new-password-3')).status).toBe(401);
    expect((await request(f.app).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', oldSession)).status).toBe(401);
    expect((await login(NEW_EMAIL, NEW_PASSWORD)).status).toBe(401);
    expect((await login(NEW_EMAIL, 'another-new-password-2')).status).toBe(200);
  });

  it('changes your own password, and needs the current one', async () => {
    const cookies = cookiesOf(await login(NEW_EMAIL, 'another-new-password-2'));
    const change = (currentPassword: string, newPassword: string) =>
      request(f.app).post('/api/v1/auth/change-password').set(CSRF).set('Cookie', cookies).send({ currentPassword, newPassword });
    expect((await change('wrong-current-password', 'yet-another-password-4')).status).toBe(400);
    expect((await change('another-new-password-2', 'another-new-password-2')).status).toBe(400);
    expect((await change('another-new-password-2', 'yet-another-password-4')).status).toBe(200);
    expect((await request(f.app).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookies)).status).toBe(401);
    expect((await login(NEW_EMAIL, 'yet-another-password-4')).status).toBe(200);
    expect((await login(NEW_EMAIL, 'another-new-password-2')).status).toBe(401);
  });

  it('accepts a password of 6 characters and refuses one of 5', async () => {
    const cookies = cookiesOf(await login(NEW_EMAIL, 'yet-another-password-4'));
    const change = (currentPassword: string, newPassword: string) =>
      request(f.app).post('/api/v1/auth/change-password').set(CSRF).set('Cookie', cookies).send({ currentPassword, newPassword });
    const refused = await change('yet-another-password-4', 'abc12');
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toMatch(/at least 6/i);
    expect((await change('yet-another-password-4', 'abc123')).status).toBe(200);
    expect((await login(NEW_EMAIL, 'abc123')).status).toBe(200);
  });
});

describe('ending a project membership', () => {
  it('removes access at once and keeps the record as history', async () => {
    expect((await f.get('contractor', `/projects/${f.projectId}/site-visits`)).status).toBe(200);
    const members = await f.get('ict', `/projects/${f.projectId}/members`);
    const member = (members.body.data as { id: string; userId: string }[]).find((m) => m.userId === f.ids['contractor']);

    expect((await f.post('contractor', `/projects/${f.projectId}/members/${member!.id}/end`)).status).toBe(403);
    const ended = await f.post('ict', `/projects/${f.projectId}/members/${member!.id}/end`);
    expect(ended.status).toBe(200);
    expect(ended.body.data).toMatchObject({ status: 'ended' });
    expect(ended.body.data.endedAt).toBeTruthy();

    expect((await f.get('contractor', `/projects/${f.projectId}/site-visits`)).status).toBe(403);
    expect((await f.get('contractor', '/projects')).body.data).toHaveLength(0);
    expect((await f.post('ict', `/projects/${f.projectId}/members/${member!.id}/end`)).status).toBe(409);
    expect((await f.post('ict', `/projects/${f.projectId}/members/${f.ids['pm']}/end`)).status).toBe(404);
  });
});

