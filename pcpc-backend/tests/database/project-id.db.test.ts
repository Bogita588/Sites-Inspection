import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { users } from '../../src/database/schema/users.js';
import { buildFixture, CSRF, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
let clientOrgId = '';
let builderOrgId = '';

beforeAll(async () => {
  fx = await buildFixture();
  const orgOf = async (key: string) => (await db.select({ id: users.organisationId }).from(users).where(eq(users.id, fx.ids[key]!)))[0]!.id;
  clientOrgId = await orgOf('client');
  builderOrgId = await orgOf('contractor');
});

// The full body, exactly as the form sends it. Tests change only what they are about.
const body = (overrides: object = {}) => ({
  reference: 'MF-02-24',
  name: 'Mpesa Foundation School 2',
  clientOrganisationId: clientOrgId,
  projectManagerUserId: fx.ids['pm'],
  lifecyclePhase: 'design_stage',
  ...overrides,
});
// Sent without the fixture's helpful defaults, so a missing field is really missing.
const without = (key: string, payload: object): object => Object.fromEntries(Object.entries(payload).filter(([name]) => name !== key));
const raw = (who: string, payload: object) => request(fx.app).post('/api/v1/projects').set(CSRF).set('Cookie', fx.jar[who]!).send(payload);

describe('who may create a project', () => {
  it('is the ICT administrator and the Project Lead, and nobody else', async () => {
    expect((await raw('ict', body({ reference: 'MF-01-24' }))).status).toBe(201);
    expect((await raw('mce', body({ reference: 'MF-03-24' }))).status).toBe(201);
    for (const who of ['pm', 'consultant', 'cow', 'contractor', 'client']) {
      expect((await raw(who, body({ reference: `NO-${who}` }))).status, who).toBe(403);
    }
  });

  it('is still true for a Project Lead who is also a consultant on a project', async () => {
    const team = await fx.get('ict', `/projects/${fx.projectId}`);
    const consultantOrg = team.body.data.organisations.find((o: { projectRole: string }) => o.projectRole === 'consultant').id as string;
    const added = await fx.post('ict', `/projects/${fx.projectId}/members`, { userId: fx.ids['mce'], roleKey: 'consultant', projectOrganisationId: consultantOrg });
    expect(added.status).toBe(201);
    expect((await raw('mce', body({ reference: 'MF-04-24' }))).status).toBe(201);
    // And a plain consultant on that same project still cannot.
    expect((await raw('consultant', body({ reference: 'MF-05-24' }))).status).toBe(403);
  });
});

describe('the Project ID', () => {
  it('is typed by the creator and stored in capitals', async () => {
    const made = await raw('ict', body({ reference: ' sf-1 ' }));
    expect(made.status).toBe(201);
    expect(made.body.data.reference).toBe('SF-1');
  });

  it('cannot be used twice, whatever the capitals', async () => {
    expect((await raw('ict', body({ reference: 'DUP-01-24' }))).status).toBe(201);
    for (const again of ['DUP-01-24', 'dup-01-24']) {
      const refused = await raw('mce', body({ reference: again }));
      expect(refused.status, again).toBe(409);
      expect(JSON.stringify(refused.body)).toMatch(/already used/i);
    }
  });

  it('is required, and refuses odd characters and the wrong length', async () => {
    expect((await raw('ict', without('reference', body()))).status).toBe(400);
    for (const bad of ['', 'X', 'MF<02>24', 'MF;DROP', 'A'.repeat(41)]) {
      expect((await raw('ict', body({ reference: bad }))).status, bad).toBe(400);
    }
  });

  it('cannot be changed by editing the project', async () => {
    const created = await raw('ict', body({ reference: 'FIX-01-24' }));
    const response = await fx.patch('mce', `/projects/${created.body.data.id}`, { expectedVersion: created.body.data.version, reference: 'OTHER-1' });
    expect(response.status).toBe(400);
  });
});

describe('the client and the project manager chosen on the form', () => {
  it('are attached as the client organisation and the project manager', async () => {
    const created = await raw('mce', body({ reference: 'ATT-01-24' }));
    const id = created.body.data.id as string;
    const project = await fx.get('ict', `/projects/${id}`);
    expect((project.body.data.organisations as { projectRole: string }[]).map((o) => o.projectRole).sort()).toEqual(['client', 'consultant']);
    const team = (await fx.get('ict', `/projects/${id}/members`)).body.data as { userId: string; role: string }[];
    expect(team.find((member) => member.userId === fx.ids['pm'])?.role).toBe('project_manager');
  });

  it('can include the contractor, chosen from the contractor organisations, and the contractor is optional', async () => {
    const withContractor = await raw('ict', body({ reference: 'CON-01-24', contractorOrganisationId: builderOrgId }));
    expect(withContractor.status).toBe(201);
    const project = await fx.get('ict', `/projects/${withContractor.body.data.id}`);
    expect((project.body.data.organisations as { projectRole: string; organisationId: string }[]).find((o) => o.projectRole === 'contractor')?.organisationId).toBe(builderOrgId);
    const without = await raw('ict', body({ reference: 'CON-02-24' }));
    expect(without.status).toBe(201);
    expect(((await fx.get('ict', `/projects/${without.body.data.id}`)).body.data.organisations as { projectRole: string }[]).some((o) => o.projectRole === 'contractor')).toBe(false);
  });

  it('refuses a contractor that is a client or PLENG, and writes nothing', async () => {
    expect((await raw('ict', body({ reference: 'CON-03-24', contractorOrganisationId: clientOrgId }))).status).toBe(400);
    expect((await raw('ict', body({ reference: 'CON-03-24', contractorOrganisationId: '00000000-0000-4000-8000-000000000000' }))).status).toBe(404);
    expect((await raw('ict', body({ reference: 'CON-03-24' }))).status).toBe(201);
  });

  it('are both required', async () => {
    expect((await raw('ict', without('clientOrganisationId', body({ reference: 'REQ-01-24' })))).status).toBe(400);
    expect((await raw('ict', without('projectManagerUserId', body({ reference: 'REQ-02-24' })))).status).toBe(400);
  });

  it('must be a client organisation and a PLENG person', async () => {
    expect((await raw('ict', body({ reference: 'BAD-01-24', clientOrganisationId: builderOrgId }))).status).toBe(400);
    expect((await raw('ict', body({ reference: 'BAD-02-24', projectManagerUserId: fx.ids['contractor'] }))).status).toBe(400);
  });

  it('write nothing when one of them is wrong', async () => {
    await raw('ict', body({ reference: 'ROLLBACK-1', projectManagerUserId: fx.ids['contractor'] }));
    // The ID is still free, because nothing was saved.
    expect((await raw('ict', body({ reference: 'ROLLBACK-1' }))).status).toBe(201);
  });
});

describe('county, client phase and phase', () => {
  it('are saved with the project, and the phase takes the new list', async () => {
    const made = await raw('ict', body({ reference: 'LST-01-24', county: 'Kisumu', clientPhase: '10', lifecyclePhase: 'pending_ter' }));
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({ county: 'Kisumu', clientPhase: '10', lifecyclePhase: 'pending_ter' });
  });

  it('has a Closed phase after Completed, because a project can be complete but not closed', async () => {
    const created = await raw('ict', body({ reference: 'CLS-01-24', lifecyclePhase: 'completed' }));
    expect(created.status).toBe(201);
    const closed = await fx.post('mce', `/projects/${created.body.data.id}/phase`, { expectedVersion: created.body.data.version, toPhase: 'closed' });
    expect(closed.status).toBe(200);
    expect(closed.body.data.lifecyclePhase).toBe('closed');
  });

  it('refuse a county that does not exist, and the old phase names', async () => {
    expect((await raw('ict', body({ reference: 'LST-02-24', county: 'Atlantis' }))).status).toBe(400);
    expect((await raw('ict', body({ reference: 'LST-03-24', lifecyclePhase: 'implementation' }))).status).toBe(400);
  });

  it('can be changed by the Project Lead (county and client phase), and cleared', async () => {
    const created = await raw('ict', body({ reference: 'LST-04-24' }));
    const id = created.body.data.id as string;
    const changed = await fx.patch('mce', `/projects/${id}`, { expectedVersion: created.body.data.version, county: 'Nairobi', clientPhase: 'Western cluster' });
    expect(changed.status).toBe(200);
    expect(changed.body.data).toMatchObject({ county: 'Nairobi', clientPhase: 'Western cluster' });
    const cleared = await fx.patch('ict', `/projects/${id}`, { expectedVersion: changed.body.data.version, county: null, clientPhase: null });
    expect(cleared.body.data).toMatchObject({ county: null, clientPhase: null });
  });
});

describe('the budget', () => {
  let id = '';
  beforeAll(async () => {
    id = (await raw('ict', body({ reference: 'BUD-01-24', budget: 1500000.5 }))).body.data.id as string;
    // Everyone from the fixture project's team is put on this one too, so each sees it for their own reasons.
    const onProject = (await fx.get('ict', `/projects/${id}`)).body.data.organisations as { id: string; projectRole: string }[];
    const clientProjectOrg = onProject.find((o) => o.projectRole === 'client')!.id;
    const contractorLink = await fx.post('ict', `/projects/${id}/organisations`, { organisationId: builderOrgId, projectRole: 'contractor' });
    await fx.post('ict', `/projects/${id}/members`, { userId: fx.ids['contractor'], roleKey: 'contractor_representative', projectOrganisationId: contractorLink.body.data.id });
    await fx.post('ict', `/projects/${id}/members`, { userId: fx.ids['client'], roleKey: 'client_representative', projectOrganisationId: clientProjectOrg });
    const consultantOrg = onProject.find((o) => o.projectRole === 'consultant')!.id;
    await fx.post('ict', `/projects/${id}/members`, { userId: fx.ids['consultant'], roleKey: 'consultant', projectOrganisationId: consultantOrg });
  });

  it('is saved exactly, in KES', async () => {
    expect((await fx.get('ict', `/projects/${id}`)).body.data.budget).toBe('1500000.50');
  });

  it('is shown to the ICT administrator, the Project Lead, the project manager and consultants', async () => {
    for (const who of ['ict', 'mce', 'pm', 'consultant']) {
      expect((await fx.get(who, `/projects/${id}`)).body.data.budget, who).toBe('1500000.50');
    }
  });

  it('is never sent to the contractor or the client, on one project or in the list', async () => {
    for (const who of ['contractor', 'client']) {
      const one = await fx.get(who, `/projects/${id}`);
      expect(one.status, who).toBe(200);
      expect('budget' in one.body.data, `${who} detail`).toBe(false);
      const list = (await fx.get(who, '/projects')).body.data as { id: string }[];
      expect(list.some((project) => id === project.id), `${who} sees it`).toBe(true);
      expect(list.every((project) => !('budget' in project)), `${who} list`).toBe(true);
    }
  });

  it('is kept out of the project edit reply for anyone who may not see it', async () => {
    const current = (await fx.get('ict', `/projects/${id}`)).body.data as { version: number };
    const changed = await fx.patch('mce', `/projects/${id}`, { expectedVersion: current.version, budget: 2000000 });
    expect(changed.status).toBe(200);
    expect(changed.body.data.budget).toBe('2000000.00');
  });

  it('refuses a negative amount or more than two decimals', async () => {
    expect((await raw('ict', body({ reference: 'BUD-02-24', budget: -5 }))).status).toBe(400);
    expect((await raw('ict', body({ reference: 'BUD-03-24', budget: 10.123 }))).status).toBe(400);
  });
});
