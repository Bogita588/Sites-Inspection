import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { organisations } from '../../src/database/schema/organisations.js';
import { users } from '../../src/database/schema/users.js';
import { hashPassword } from '../../src/features/auth/index.js';
import { buildFixture, CSRF, PASSWORD, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
let schoolOrg = '';
let clinicOrg = '';

/** A person at an organisation, signed in so the tests can act as them. */
async function signedIn(key: string, organisationId: string): Promise<string> {
  const [row] = await db
    .insert(users)
    .values({ organisationId, email: `${key}@test.local`, passwordHash: await hashPassword(PASSWORD), fullName: key, status: 'active' })
    .returning({ id: users.id });
  fx.ids[key] = row!.id;
  const login = await request(fx.app).post('/api/v1/auth/login').set(CSRF).send({ email: `${key}@test.local`, password: PASSWORD });
  expect(login.status, `login ${key}`).toBe(200);
  const header = login.headers['set-cookie'] as unknown as string[];
  fx.jar[key] = header.map((cookie) => cookie.split(';')[0] ?? '');
  return row!.id;
}

const project = async (name: string) => (await fx.post('ict', '/projects', { name, lifecyclePhase: 'in_progress', projectManagerUserId: fx.ids['pm'] })).body.data.id as string;
const team = async (projectId: string) => (await fx.get('pm', `/projects/${projectId}/members`)).body.data as { userId: string; role: string; organisationRole: string; organisationName: string }[];

beforeAll(async () => {
  fx = await buildFixture();
  schoolOrg = (await db.insert(organisations).values({ name: 'Mpukoni Health Centre', type: 'other' }).returning({ id: organisations.id }))[0]!.id;
  clinicOrg = (await db.insert(organisations).values({ name: 'County Health Office', type: 'other' }).returning({ id: organisations.id }))[0]!.id;
  await signedIn('school_rep', schoolOrg);
  await signedIn('county_rep', clinicOrg);
});

describe('a beneficiary is apart from the client, and optional', () => {
  it('is not on a project until someone adds it: the usual project has a client, a consultant and a contractor only', async () => {
    const details = (await fx.get('ict', `/projects/${fx.projectId}`)).body.data;
    expect(details.organisations.map((o: { projectRole: string }) => o.projectRole).sort()).toEqual(['client', 'consultant', 'contractor']);
  });

  it('comes onto a project with its representative, as a beneficiary and not as a second client, whatever its kind of organisation', async () => {
    const projectId = await project('With a beneficiary');
    const added = await fx.post('pm', `/projects/${projectId}/team`, { people: [{ userId: fx.ids['school_rep'], roleKey: 'beneficiary_representative' }] });
    expect(added.status).toBe(201);
    expect(added.body.data.organisationsAdded).toEqual([expect.objectContaining({ organisationName: 'Mpukoni Health Centre', projectRole: 'beneficiary' })]);
    const entry = (await team(projectId)).find((m) => m.userId === fx.ids['school_rep'])!;
    expect(entry).toMatchObject({ role: 'beneficiary_representative', organisationRole: 'beneficiary' });
    const roles = (await fx.get('ict', `/projects/${projectId}`)).body.data.organisations.map((o: { projectRole: string }) => o.projectRole);
    expect(roles.filter((r: string) => r === 'client')).toHaveLength(1);
  });

  it('may be more than one on a project', async () => {
    const projectId = await project('Two beneficiaries');
    const added = await fx.post('pm', `/projects/${projectId}/team`, {
      people: [
        { userId: fx.ids['school_rep'], roleKey: 'beneficiary_representative' },
        { userId: fx.ids['county_rep'], roleKey: 'beneficiary_representative' },
      ],
    });
    expect(added.status).toBe(201);
    expect((await team(projectId)).filter((m) => m.organisationRole === 'beneficiary')).toHaveLength(2);
  });

  it('can also be added the long way: the organisation first, then the person', async () => {
    const projectId = await project('Beneficiary by hand');
    const org = await fx.post('pm', `/projects/${projectId}/organisations`, { organisationId: schoolOrg, projectRole: 'beneficiary' });
    expect(org.status).toBe(201);
    const member = await fx.post('pm', `/projects/${projectId}/members`, { userId: fx.ids['school_rep'], roleKey: 'beneficiary_representative', projectOrganisationId: org.body.data.id });
    expect(member.status).toBe(201);
  });
});

describe('who can be a beneficiary representative', () => {
  it('is nobody from PLENG or the contractor, who are other parties; and the role cannot sit under the client', async () => {
    const projectId = await project('Wrong people');
    for (const key of ['consultant', 'contractor']) {
      const refused = await fx.post('pm', `/projects/${projectId}/team`, { people: [{ userId: fx.ids[key], roleKey: 'beneficiary_representative' }] });
      expect(refused.status, key).toBe(400);
    }
    const clientOrganisation = (await fx.get('ict', `/projects/${projectId}`)).body.data.organisations.find((o: { projectRole: string }) => o.projectRole === 'client').id as string;
    const underClient = await fx.post('pm', `/projects/${projectId}/members`, { userId: fx.ids['client'], roleKey: 'beneficiary_representative', projectOrganisationId: clientOrganisation });
    expect(underClient.status).toBe(400);
  });

  it('and nobody else can sit under a beneficiary organisation', async () => {
    const projectId = await project('Wrong role');
    const org = await fx.post('pm', `/projects/${projectId}/organisations`, { organisationId: schoolOrg, projectRole: 'beneficiary' });
    const refused = await fx.post('pm', `/projects/${projectId}/members`, { userId: fx.ids['school_rep'], roleKey: 'client_representative', projectOrganisationId: org.body.data.id });
    expect(refused.status).toBe(400);
  });

  it('can be a person’s usual role when they are invited', async () => {
    const created = await fx.post('ict', '/users', { email: 'newschool@test.local', fullName: 'New School Rep', organisationId: schoolOrg, usualRoleKey: 'beneficiary_representative' });
    expect([200, 201]).toContain(created.status);
  });
});

describe('what a beneficiary representative may do: the same as the client’s representative', () => {
  let projectId = '';
  beforeAll(async () => {
    projectId = await project('Beneficiary rights');
    await fx.post('pm', `/projects/${projectId}/team`, { people: [{ userId: fx.ids['school_rep'], roleKey: 'beneficiary_representative' }, { userId: fx.ids['client'], roleKey: 'client_representative' }] });
  });

  it('writes suggestions and reads them, as the client does', async () => {
    const written = await fx.post('school_rep', `/projects/${projectId}/suggestions`, { description: 'Please add a ramp at the clinic entrance' });
    expect(written.status).toBe(201);
    expect((await fx.get('school_rep', `/projects/${projectId}/suggestions`)).status).toBe(200);
    expect((await fx.get('client', `/projects/${projectId}/suggestions`)).body.data.some((s: { id: string }) => s.id === written.body.data.id)).toBe(true);
  });

  it('reads what is shared with the client side, and writes nothing in the book', async () => {
    for (const path of ['instructions', 'observations']) expect((await fx.get('school_rep', `/projects/${projectId}/${path}`)).status, path).toBe(200);
    expect((await fx.post('school_rep', `/projects/${projectId}/observations`, { description: 'Anything' })).status).toBe(403);
    expect((await fx.post('school_rep', `/projects/${projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-01', body: 'Do this now' })).status).toBe(403);
  });

  it('cannot decide a suggestion or change the project or its team', async () => {
    const written = await fx.post('school_rep', `/projects/${projectId}/suggestions`, { description: 'Another idea for the school' });
    expect((await fx.post('school_rep', `/projects/${projectId}/suggestions/${written.body.data.id}/decision`, { decision: 'accepted' })).status).toBe(403);
    const version = (await fx.get('ict', `/projects/${projectId}`)).body.data.version as number;
    expect((await fx.patch('school_rep', `/projects/${projectId}`, { expectedVersion: version, name: 'Taken over' })).status).toBe(403);
    expect((await fx.post('school_rep', `/projects/${projectId}/members`, { userId: fx.ids['county_rep'], roleKey: 'beneficiary_representative', projectOrganisationId: '0197a0a0-0000-7000-8000-000000000000' })).status).toBe(403);
  });

  it('sees the project overview as the client does, with no internal figures', async () => {
    const overview = await fx.get('school_rep', `/projects/${projectId}/overview`);
    expect(overview.status).toBe(200);
    expect(overview.body.data.view).toBe('client');
  });

  it('sees nothing of a project it is not on', async () => {
    expect((await fx.get('school_rep', `/projects/${fx.projectId}/suggestions`)).status).toBe(403);
  });
});
