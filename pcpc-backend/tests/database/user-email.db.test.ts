import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildFixture, CSRF, type Fixture } from '../setup/fixture.js';

let f: Fixture;
let orgId = '';

const PASSWORD = 'a-good-password-1';
const login = (email: string, password: string) => request(f.app).post('/api/v1/auth/login').set(CSRF).send({ email, password });
const accept = (token: string, password: string) => request(f.app).post('/api/v1/auth/accept-invite').set(CSRF).send({ token, password });

async function invite(email: string) {
  const created = await f.post('ict', '/users', { organisationId: orgId, email, fullName: 'Mistyped Person' });
  expect(created.status).toBe(201);
  return { id: created.body.data.user.id as string, token: created.body.data.invite.token as string };
}

beforeAll(async () => {
  f = await buildFixture();
  orgId = (await f.post('ict', '/organisations', { name: 'Email Fix Builders', type: 'contractor' })).body.data.id as string;
});

describe('correcting a person\'s email address', () => {
  it('lets only an administrator do it, and not for oneself', async () => {
    const person = await invite('typo@fix.test');
    expect((await f.patch('consultant', `/users/${person.id}`, { email: 'right@fix.test' })).status).toBe(403);
    const self = await f.patch('ict', `/users/${f.ids['ict']}`, { email: 'ict-new@fix.test' });
    expect(self.status).toBe(400);
  });

  it('changes the address of someone not yet signed up, and the link sent to the old address stops working', async () => {
    const person = await invite('tpyo@fix.test');
    const changed = await f.patch('ict', `/users/${person.id}`, { email: ' Right.Address@Fix.test ' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.email).toBe('right.address@fix.test');
    expect((await accept(person.token, PASSWORD)).status).toBe(401);

    const fresh = await f.post('ict', `/users/${person.id}/resend-invite`);
    expect(fresh.status).toBe(201);
    expect((await accept(fresh.body.data.invite.token as string, PASSWORD)).status).toBe(200);
    expect((await login('right.address@fix.test', PASSWORD)).status).toBe(200);
    expect((await login('tpyo@fix.test', PASSWORD)).status).toBe(401);
  });

  it('changes the sign-in address of an active person, and cancels a reset link sent to the old one', async () => {
    const person = await invite('before@fix.test');
    expect((await accept(person.token, PASSWORD)).status).toBe(200);
    const reset = await f.post('ict', `/users/${person.id}/password-reset`);
    const resetToken = reset.body.data.token as string;

    expect((await f.patch('ict', `/users/${person.id}`, { email: 'after@fix.test' })).status).toBe(200);
    const useReset = await request(f.app).post('/api/v1/auth/reset-password').set(CSRF).send({ token: resetToken, password: 'another-password-2' });
    expect(useReset.status).toBe(401);
    expect((await login('before@fix.test', PASSWORD)).status).toBe(401);
    expect((await login('after@fix.test', PASSWORD)).status).toBe(200);
  });

  it('refuses an address that someone else already has, and an invalid one', async () => {
    const person = await invite('first@fix.test');
    await invite('second@fix.test');
    const clash = await f.patch('ict', `/users/${person.id}`, { email: 'SECOND@fix.test' });
    expect(clash.status).toBe(409);
    expect(clash.body.error.message).toMatch(/already exists/);
    expect((await f.patch('ict', `/users/${person.id}`, { email: 'not-an-email' })).status).toBe(400);
    expect((await f.get('ict', `/users/${person.id}`)).body.data.email).toBe('first@fix.test');
  });

  it('does nothing when the address is the same, and records a change in the audit log with the old and new address', async () => {
    const person = await invite('same@fix.test');
    expect((await f.patch('ict', `/users/${person.id}`, { email: 'SAME@fix.test' })).status).toBe(200);
    const before = JSON.stringify((await f.get('ict', `/audit-logs?action=user.updated&entityId=${person.id}`)).body);
    expect(before).not.toContain('same@fix.test');

    expect((await f.patch('ict', `/users/${person.id}`, { email: 'changed@fix.test' })).status).toBe(200);
    const after = JSON.stringify((await f.get('ict', `/audit-logs?action=user.updated&entityId=${person.id}`)).body);
    expect(after).toContain('same@fix.test');
    expect(after).toContain('changed@fix.test');
  });
});
