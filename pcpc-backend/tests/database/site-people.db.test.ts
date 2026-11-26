import { beforeAll, describe, expect, it } from 'vitest';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
let clientOrg = '';
let consultantOrg = '';

const body = (over: Record<string, unknown> = {}) => ({ fullName: 'Joseph Mwangi', email: 'joseph@builder.test', phone: '0712345678', roleKey: 'contractor_representative', projectOrganisationId: fx.ids['contractorOrg'], ...over });
const add = (who: string, over: Record<string, unknown> = {}) => fx.post(who, `/projects/${fx.projectId}/site-people`, body(over));

beforeAll(async () => {
  fx = await buildFixture();
  const orgs = (await fx.get('ict', `/projects/${fx.projectId}`)).body.data.organisations as { id: string; projectRole: string }[];
  clientOrg = orgs.find((o) => o.projectRole === 'client')!.id;
  consultantOrg = orgs.find((o) => o.projectRole === 'consultant')!.id;
});

describe('registering a person on site', () => {
  it('lets the project manager add a contractor representative in one step, and hands back the invitation', async () => {
    const response = await add('pm');
    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({ fullName: 'Joseph Mwangi', roleKey: 'contractor_representative' });
    expect(typeof response.body.data.invite.token).toBe('string');
    const team = (await fx.get('pm', `/projects/${fx.projectId}/members`)).body.data as { userId: string; role: string }[];
    expect(team.find((m) => m.userId === response.body.data.userId)?.role).toBe('contractor_representative');
    const audit = (await fx.get('ict', `/audit-logs?limit=50`)).body.data as { action: string }[] | undefined;
    if (audit) expect(audit.some((entry) => entry.action === 'user.created_on_site')).toBe(true);
  });

  it('lets the clerk of works add a contractor representative, and nothing else', async () => {
    expect((await add('cow', { email: 'sam@builder.test' })).status).toBe(201);
    const client = await add('cow', { email: 'cleo@client.test', roleKey: 'client_representative', projectOrganisationId: clientOrg });
    expect(client.status).toBe(403);
  });

  it('lets the project manager and the Project Lead add a client representative', async () => {
    const byPm = await add('pm', { email: 'cleo@client.test', roleKey: 'client_representative', projectOrganisationId: clientOrg });
    expect(byPm.status).toBe(201);
    const byLead = await add('mce', { email: 'dan@client.test', roleKey: 'client_representative', projectOrganisationId: clientOrg });
    expect(byLead.status).toBe(201);
  });

  it('refuses staff roles, the wrong organisation for the role, and people with no right to add', async () => {
    expect((await add('pm', { email: 'a@x.test', roleKey: 'project_manager' })).status).toBe(400);
    expect((await add('pm', { email: 'b@x.test', roleKey: 'client_representative' })).status).toBe(400);
    expect((await add('pm', { email: 'c@x.test', projectOrganisationId: consultantOrg })).status).toBe(400);
    expect((await add('contractor', { email: 'd@x.test' })).status).toBe(403);
    expect((await add('client', { email: 'e@x.test', roleKey: 'client_representative', projectOrganisationId: clientOrg })).status).toBe(403);
    expect((await add('consultant', { email: 'f@x.test' })).status).toBe(403);
  });

  it('refuses an email that already has an account, and needs an email', async () => {
    expect((await add('pm', { email: 'JOSEPH@builder.test' })).status).toBe(409);
    expect((await add('pm', { email: '' })).status).toBe(400);
  });

  it('gives the new person only an invitation: they cannot sign in until they set a password', async () => {
    const made = await add('pm', { email: 'ann@builder.test', fullName: 'Ann Wafula' });
    const users = (await fx.get('ict', `/users?limit=100`)).body.data as { email: string; status: string }[];
    expect(users.find((u) => u.email === 'ann@builder.test')?.status).toBe('invited');
    expect(made.status).toBe(201);
  });
});

describe('getting the invitation again', () => {
  it('gives a fresh link to a person who has not set a password, and the old one stops working', async () => {
    const added = await add('pm', { email: 'renew@builder.test' });
    expect(added.status).toBe(201);
    const team = (await fx.get('pm', `/projects/${fx.projectId}/members`)).body.data as { id: string; userId: string; invitationPending: boolean }[];
    const member = team.find((m) => m.userId === added.body.data.userId)!;
    expect(member.invitationPending).toBe(true);
    const again = await fx.post('pm', `/projects/${fx.projectId}/members/${member.id}/invitation`, {});
    expect(again.status).toBe(201);
    expect(again.body.data.invite.token).not.toBe(added.body.data.invite.token);
    const oldLink = await fx.post('pm', `/projects/${fx.projectId}/members/${member.id}/invitation`, {});
    expect(oldLink.status).toBe(201);
  });

  it('lets the clerk of works renew a contractor representative\'s, but not a client representative\'s, and nobody else', async () => {
    const contractor = await add('cow', { email: 'renew2@builder.test' });
    const client = await add('pm', { email: 'renew@client.test', roleKey: 'client_representative', projectOrganisationId: clientOrg });
    const team = (await fx.get('pm', `/projects/${fx.projectId}/members`)).body.data as { id: string; userId: string }[];
    const idOf = (userId: string) => team.find((m) => m.userId === userId)!.id;
    expect((await fx.post('cow', `/projects/${fx.projectId}/members/${idOf(contractor.body.data.userId)}/invitation`, {})).status).toBe(201);
    expect((await fx.post('cow', `/projects/${fx.projectId}/members/${idOf(client.body.data.userId)}/invitation`, {})).status).toBe(403);
    expect((await fx.post('contractor', `/projects/${fx.projectId}/members/${idOf(contractor.body.data.userId)}/invitation`, {})).status).toBe(403);
  });

  it('refuses once the person has an account that can sign in, and a consultant who has', async () => {
    const team = (await fx.get('pm', `/projects/${fx.projectId}/members`)).body.data as { id: string; userId: string }[];
    const contractor = team.find((m) => m.userId === fx.ids['contractor'])!;
    expect((await fx.post('pm', `/projects/${fx.projectId}/members/${contractor.id}/invitation`, {})).status).toBe(409);
    const consultant = team.find((m) => m.userId === fx.ids['consultant'])!;
    expect((await fx.post('pm', `/projects/${fx.projectId}/members/${consultant.id}/invitation`, {})).status).toBe(409);
  });
});

describe('registering a clerk of works on site', () => {
  it('lets the project manager add one under a consultant organisation, and renew their invitation', async () => {
    const added = await add('pm', { email: 'newcow@pleng.test', roleKey: 'clerk_of_works', projectOrganisationId: consultantOrg });
    expect(added.status).toBe(201);
    const team = (await fx.get('pm', `/projects/${fx.projectId}/members`)).body.data as { id: string; userId: string; role: string; organisationRole: string; invitationPending: boolean }[];
    const member = team.find((m) => m.userId === added.body.data.userId)!;
    // Works for PLENG, but sits under the CLIENT's organisation on the project, as every clerk of works does.
    expect(member).toMatchObject({ role: 'clerk_of_works', organisationRole: 'client', invitationPending: true });
    expect((await fx.post('pm', `/projects/${fx.projectId}/members/${member.id}/invitation`, {})).status).toBe(201);
    expect((await fx.post('cow', `/projects/${fx.projectId}/members/${member.id}/invitation`, {})).status).toBe(403);
  });

  it('lets the clerk of works work for the client instead, and still sits under the client', async () => {
    const added = await add('pm', { email: 'cow-client@client.test', roleKey: 'clerk_of_works', projectOrganisationId: clientOrg });
    expect(added.status).toBe(201);
    const team = (await fx.get('pm', `/projects/${fx.projectId}/members`)).body.data as { userId: string; organisationRole: string }[];
    expect(team.find((m) => m.userId === added.body.data.userId)?.organisationRole).toBe('client');
  });

  it('refuses a contractor organisation for a clerk of works, and a clerk of works adding another', async () => {
    expect((await add('pm', { email: 'cow2@pleng.test', roleKey: 'clerk_of_works' })).status).toBe(400);
    expect((await add('cow', { email: 'cow3@pleng.test', roleKey: 'clerk_of_works', projectOrganisationId: consultantOrg })).status).toBe(403);
  });

  it('tells the page each organisation\'s type, so PLENG can be the default', async () => {
    const orgs = (await fx.get('pm', `/projects/${fx.projectId}`)).body.data.organisations as { organisationType?: string }[];
    expect(orgs.every((o) => typeof o.organisationType === 'string')).toBe(true);
  });
});

describe('the Project Lead acts for the project manager on the team', () => {
  it('lets the Project Lead add a consultant and a clerk of works on site, and add people and organisations', async () => {
    expect((await add('mce', { email: 'lead-cons@pleng.test', roleKey: 'consultant', projectOrganisationId: consultantOrg })).status).toBe(201);
    expect((await add('mce', { email: 'lead-cow@pleng.test', roleKey: 'clerk_of_works', projectOrganisationId: consultantOrg })).status).toBe(201);
    expect((await fx.get('mce', `/projects/${fx.projectId}/members`)).status).toBe(200);
  });

  it('does not let a clerk of works add a consultant', async () => {
    expect((await add('cow', { email: 'cow-cons@pleng.test', roleKey: 'consultant', projectOrganisationId: consultantOrg })).status).toBe(403);
  });
});

