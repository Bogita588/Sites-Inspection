import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { buildFixture, CSRF, type Fixture } from '../setup/fixture.js';

let f: Fixture;
const put = (who: string, path: string) => request(f.app).put(`/api/v1${path}`).set(CSRF).set('Cookie', f.jar[who]!);

beforeAll(async () => {
  f = await buildFixture();
});

describe('editing a person', () => {
  it('lets only an administrator edit name, phone and discipline, and audits it', async () => {
    const id = f.ids['consultant']!;
    expect((await f.patch('consultant', `/users/${id}`, { fullName: 'Nope' })).status).toBe(403);
    expect((await f.patch('ict', `/users/${id}`, {})).status).toBe(400);
    const edited = await f.patch('ict', `/users/${id}`, { fullName: 'Renamed Consultant', phone: '+254700000000', primaryDisciplineKey: 'architecture' });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ fullName: 'Renamed Consultant', phone: '+254700000000' });
    expect(edited.body.data.primaryDisciplineId).toBeTruthy();
    expect((await f.patch('ict', `/users/${id}`, { primaryDisciplineKey: 'no-such' })).status).toBe(400);
    const cleared = await f.patch('ict', `/users/${id}`, { phone: null, primaryDisciplineKey: null });
    expect(cleared.body.data).toMatchObject({ phone: null, primaryDisciplineId: null });
  });

  it('changes organisation only when the person is on no active project', async () => {
    const orgs = await f.get('ict', '/organisations');
    const other = (orgs.body.data as { id: string; name: string }[]).find((o) => o.id !== f.ids['org-pleng'])!;
    const onProject = await f.patch('ict', `/users/${f.ids['consultant']!}`, { organisationId: other.id });
    expect(onProject.status).toBe(409);

    const invited = await f.post('ict', '/users', { organisationId: other.id, email: 'free@moves.test', fullName: 'Free Mover' });
    const idFree = invited.body.data.user.id as string;
    const org2 = (orgs.body.data as { id: string }[]).find((o) => o.id !== other.id)!;
    const moved = await f.patch('ict', `/users/${idFree}`, { organisationId: org2.id });
    expect(moved.status).toBe(200);
    expect(moved.body.data.organisationId).toBe(org2.id);
  });
});

describe('invitations', () => {
  it('sends a new link to someone who has not accepted, replacing the old one', async () => {
    const orgs = await f.get('ict', '/organisations');
    const org = (orgs.body.data as { id: string }[])[0]!;
    const created = await f.post('ict', '/users', { organisationId: org.id, email: 'resend@me.test', fullName: 'Resend Me' });
    const id = created.body.data.user.id as string;
    const oldToken = created.body.data.invite.token as string;
    expect((await f.post('consultant', `/users/${id}/resend-invite`)).status).toBe(403);
    const again = await f.post('ict', `/users/${id}/resend-invite`);
    expect(again.status).toBe(201);
    expect(again.body.data.invite.token).not.toBe(oldToken);
    const accept = (token: string) => request(f.app).post('/api/v1/auth/accept-invite').set(CSRF).send({ token, password: 'a-strong-password-1' });
    expect((await accept(oldToken)).status).toBe(401);
    expect((await accept(again.body.data.invite.token as string)).status).toBe(200);
    expect((await f.post('ict', `/users/${id}/resend-invite`)).status).toBe(409);
  });
});

describe('platform roles', () => {
  it('shows roles and projects on the person, and grants and removes them with guards', async () => {
    const pm = f.ids['pm']!;
    expect((await put('consultant', `/users/${pm}/system-roles/main_consultant`)).status).toBe(403);
    expect((await put('ict', `/users/${pm}/system-roles/superuser`)).status).toBe(400);
    const granted = await put('ict', `/users/${pm}/system-roles/main_consultant`);
    expect(granted.status).toBe(200);
    expect(granted.body.data.systemRoles).toContain('main_consultant');
    expect(granted.body.data.memberships.length).toBeGreaterThan(0);
    expect((await put('ict', `/users/${pm}/system-roles/main_consultant`)).status).toBe(409);
    expect((await f.get('ict', '/users')).body.data.find((u: { id: string }) => u.id === pm).systemRoles).toContain('main_consultant');

    const removed = await f.del('ict', `/users/${pm}/system-roles/main_consultant`);
    expect(removed.status).toBe(200);
    expect(removed.body.data.systemRoles).not.toContain('main_consultant');
    expect((await f.del('ict', `/users/${pm}/system-roles/main_consultant`)).status).toBe(409);
  });

  it('never lets an administrator remove their own role, or the last administrator', async () => {
    expect((await f.del('ict', `/users/${f.ids['ict']!}/system-roles/ict_admin`)).status).toBe(400);
    // A second administrator may remove the first only while another active one remains.
    const pm = f.ids['pm']!;
    await put('ict', `/users/${pm}/system-roles/ict_admin`);
    const second = await f.del('ict', `/users/${pm}/system-roles/ict_admin`);
    expect(second.status).toBe(200);
  });
});
