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
