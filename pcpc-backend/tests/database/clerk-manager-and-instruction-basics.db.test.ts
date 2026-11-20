import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { organisations } from '../../src/database/schema/organisations.js';
import { users } from '../../src/database/schema/users.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
beforeAll(async () => {
  f = await buildFixture();
});

const P = () => `/projects/${f.projectId}`;
type Org = { id: string; organisationId: string; projectRole: string };
type Member = { id: string; userId: string; role: string; status: string };
const orgs = async () => (await f.get('ict', P())).body.data.organisations as Org[];
const members = async () => (await f.get('ict', `${P()}/members`)).body.data as Member[];

/** A new person at PLENG (or elsewhere), who is not yet on the project. */
async function newPerson(name: string, type: 'pleng' | 'contractor' | 'client' = 'pleng'): Promise<string> {
  const [org] = await db.select({ id: organisations.id }).from(organisations).where(eq(organisations.type, type));
  const [row] = await db.insert(users).values({ organisationId: org!.id, email: `${name}@test.local`, passwordHash: 'x', fullName: name, status: 'active' }).returning({ id: users.id });
  return row!.id;
}

describe('the clerk of works works for PLENG and sits on the client\'s side', () => {
  it('is a PLENG employee, placed under the client\'s organisation on the project', async () => {
    const [row] = await db.select({ type: organisations.type }).from(users).innerJoin(organisations, eq(organisations.id, users.organisationId)).where(eq(users.id, f.ids['cow']!));
    expect(row!.type).toBe('pleng');
    const team = await members();
    expect(team.find((m) => m.userId === f.ids['cow'])?.role).toBe('clerk_of_works');
    const client = (await orgs()).find((o) => o.projectRole === 'client')!;
    const entry = (await f.get('ict', `${P()}/members`)).body.data.find((m: { userId: string }) => m.userId === f.ids['cow']);
    expect(entry.organisationRole).toBe('client');
    expect(client.id).toBeTruthy();
  });

  it('sees what the client sees: every issued instruction, and never a draft, whatever audience a device sends', async () => {
    const make = (over: object = {}) => f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-01', body: 'Do what is described here', ...over });
    const shared = (await make()).body.data.id as string;
    const sentAsInternal = (await make({ visibility: 'internal' })).body.data;
    const draft = (await make()).body.data.id as string;
    expect(sentAsInternal.visibility).toBe('all_parties');
    for (const id of [shared, sentAsInternal.id as string]) expect((await f.post('consultant', `${P()}/instructions/${id}/transitions`, { to: 'issued' })).status).toBe(200);
    const seen = ((await f.get('cow', `${P()}/instructions`)).body.data as { id: string }[]).map((i) => i.id);
    expect(seen).toContain(shared);
    expect(seen).toContain(sentAsInternal.id);
    expect(seen).not.toContain(draft);
  });

  it('edits a draft it wrote directly, with no reason and no mark, and cannot edit one the contractor could not yet see', async () => {
    const draft = await f.post('cow', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-01', body: 'First wording of the draft' });
    expect(draft.status).toBe(201);
    expect(draft.body.data.status).toBe('draft');
    const edited = await f.patch('cow', `${P()}/instructions/${draft.body.data.id}`, { expectedVersion: draft.body.data.version, body: 'Corrected wording of the draft', dueDate: '2027-02-10' });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ body: 'Corrected wording of the draft', dueDate: '2027-02-10', amendmentCount: 0 });
    // Nobody but PLENG and the author can see a draft, so nobody else can change it.
    expect((await f.patch('contractor', `${P()}/instructions/${draft.body.data.id}`, { expectedVersion: edited.body.data.version, body: 'Contractor wording' })).status).toBe(403);
    expect((await f.patch('pm', `${P()}/instructions/${draft.body.data.id}`, { expectedVersion: edited.body.data.version, body: 'PM wording' })).status).toBe(403);
  });

  it('may be added from PLENG, but only under the client\'s organisation', async () => {
    const person = await newPerson('plenga-clerk');
    const all = await orgs();
    const client = all.find((o) => o.projectRole === 'client')!;
    const consultantOrg = all.find((o) => o.projectRole === 'consultant')!;
    const refused = await f.post('ict', `${P()}/members`, { userId: person, roleKey: 'clerk_of_works', projectOrganisationId: consultantOrg.id });
    expect(refused.status).toBe(400);
    expect(refused.body.error.message).toMatch(/client/i);
    const added = await f.post('ict', `${P()}/members`, { userId: person, roleKey: 'clerk_of_works', projectOrganisationId: client.id });
    expect(added.status).toBe(201);
  });

  it('may still be someone from the client\'s own organisation', async () => {
    const person = await newPerson('client-clerk', 'client');
    const client = (await orgs()).find((o) => o.projectRole === 'client')!;
    expect((await f.post('ict', `${P()}/members`, { userId: person, roleKey: 'clerk_of_works', projectOrganisationId: client.id })).status).toBe(201);
  });

  it('is not someone from the contractor, and no other role is placed across organisations', async () => {
    const all = await orgs();
    const client = all.find((o) => o.projectRole === 'client')!;
    const contractorPerson = await newPerson('builder-clerk', 'contractor');
    expect((await f.post('ict', `${P()}/members`, { userId: contractorPerson, roleKey: 'clerk_of_works', projectOrganisationId: client.id })).status).toBe(400);
    const plengPerson = await newPerson('plenga-consultant');
    const refused = await f.post('ict', `${P()}/members`, { userId: plengPerson, roleKey: 'consultant', projectOrganisationId: client.id });
    expect(refused.status).toBe(400);
    expect(refused.body.error.message).toMatch(/does not belong/i);
  });
});

describe('the administrator changes the project manager', () => {
  const change = (who: string, userId: string, reason = 'The project manager is on leave') => f.post(who, `${P()}/project-manager`, { userId, reason });
  const managers = async () => (await members()).filter((m) => m.status === 'active' && m.role === 'project_manager').map((m) => m.userId);

  it('is the administrator\'s alone', async () => {
    for (const who of ['pm', 'consultant', 'cow', 'contractor', 'client', 'mce']) expect((await change(who, f.ids['consultant']!)).status, who).toBe(403);
    expect(await managers()).toEqual([f.ids['pm']]);
  });

  it('puts the chosen consultant in charge, keeps the previous manager as a consultant, and records why', async () => {
    const changed = await change('ict', f.ids['consultant']!);
    expect(changed.status).toBe(200);
    expect(await managers()).toEqual([f.ids['consultant']]);
    const team = await members();
    expect(team.find((m) => m.userId === f.ids['pm'])).toMatchObject({ role: 'consultant', status: 'active' });
    const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.action, 'project.manager_changed'));
    expect(entry).toMatchObject({ actorUserId: f.ids['ict'], reason: 'The project manager is on leave', entityId: f.projectId });
  });

  it('lets whoever manages the project edit its details, as the ICT administrator does, and not the manager who was replaced', async () => {
    const edit = async (who: string) => {
      const project = (await f.get(who === 'pm' ? 'ict' : who, P())).body.data;
      return f.patch(who, P(), { expectedVersion: project.version, reason: 'Checking who may edit', description: `Edited by ${who}` });
    };
    expect((await edit('pm')).status).toBe(403);
    for (const who of ['consultant', 'ict']) expect((await edit(who)).status, who).toBe(200);
  });

  it('can hand it back again, so a project manager returning from leave takes over again', async () => {
    expect((await change('ict', f.ids['pm']!, 'The project manager is back')).status).toBe(200);
    expect(await managers()).toEqual([f.ids['pm']]);
  });

  it('refuses the wrong choices: no reason, someone not on the project, a contractor, or the person already in charge', async () => {
    expect((await f.post('ict', `${P()}/project-manager`, { userId: f.ids['consultant'], reason: 'ok' })).status).toBe(400);
    expect((await f.post('ict', `${P()}/project-manager`, { userId: f.ids['consultant'] })).status).toBe(400);
    expect((await change('ict', await newPerson('not-on-project'))).status).toBe(400);
    expect((await change('ict', f.ids['contractor']!)).status).toBe(400);
    expect((await change('ict', f.ids['cow']!)).status).toBe(400);
    expect((await change('ict', f.ids['pm']!)).status).toBe(409);
    expect(await managers()).toEqual([f.ids['pm']]);
  });
});

describe('an instruction needs no title', () => {
  const make = (over: object) => f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-01', ...over });

  it('takes its title from the first line of what the contractor must do', async () => {
    const made = await make({ body: 'Break out and repair the honeycombed concrete at column C4.\nUse non-shrink grout.' });
    expect(made.status).toBe(201);
    expect(made.body.data.title).toBe('Break out and repair the honeycombed concrete at column C4.');
  });

  it('skips blank lines, and shortens a very long first line', async () => {
    expect((await make({ body: '\n\n  Install edge protection  \nBefore any slab work.' })).body.data.title).toBe('Install edge protection');
    const long = (await make({ body: 'x'.repeat(200) })).body.data.title as string;
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.endsWith('\u2026')).toBe(true);
  });

  it('keeps a title that was given', async () => {
    expect((await make({ title: 'Repair column C4', body: 'Break out and repair the honeycombed concrete' })).body.data.title).toBe('Repair column C4');
  });
});

describe('an instruction has no priority', () => {
  it('is not stored, returned or accepted: the deadline is the only measure of urgency', async () => {
    const made = await f.post('consultant', `${P()}/instructions`, { instructionType: 'hse_compliance', dueDate: '2027-02-01', body: 'Install edge protection now', priority: 'critical' });
    expect(made.status).toBe(201);
    expect(made.body.data).not.toHaveProperty('priority');
    expect(made.body.data.dueDate).toBe('2027-02-01');
  });
});

describe('a follow-up instruction', () => {
  it('goes with an issued instruction, and shows which one it follows', async () => {
    const first = await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-01', body: 'Pour the slab on Friday' });
    const id = first.body.data.id as string;
    const early = await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-02', body: 'Pour on Monday instead', followsInstructionId: id });
    expect(early.status).toBe(400);
    await f.post('consultant', `${P()}/instructions/${id}/transitions`, { to: 'issued' });
    const followUp = await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-02', body: 'Pour on Monday instead', followsInstructionId: id });
    expect(followUp.status).toBe(201);
    expect(followUp.body.data.followsInstructionId).toBe(id);
    const original = await f.get('consultant', `${P()}/instructions/${id}`);
    expect(original.body.data.status).toBe('issued');
  });

  it('cannot follow an instruction that does not exist on this project', async () => {
    const refused = await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-02', body: 'Follows nothing', followsInstructionId: '00000000-0000-4000-8000-000000000000' });
    expect(refused.status).toBe(400);
  });

  it('can be issued by the clerk of works as well as a consultant, and the contractor reads both: the project manager writes them too, being a consultant', async () => {
    const first = await f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-01', body: 'The first instruction', visibility: 'all_parties' });
    await f.post('consultant', `${P()}/instructions/${first.body.data.id}/transitions`, { to: 'issued' });
    const second = await f.post('cow', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-03', body: 'The follow-up', followsInstructionId: first.body.data.id, visibility: 'all_parties' });
    expect(second.status).toBe(201);
    expect((await f.post('cow', `${P()}/instructions/${second.body.data.id}/transitions`, { to: 'issued' })).status).toBe(200);
    const seen = (await f.get('contractor', `${P()}/instructions`)).body.data as { id: string; followsInstructionId: string | null }[];
    expect(seen.find((i) => i.id === second.body.data.id)?.followsInstructionId).toBe(first.body.data.id);
    const fromPm = await f.post('pm', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-03', body: 'A follow-up from the PM', followsInstructionId: first.body.data.id });
    expect(fromPm.status).toBe(201);
    expect((await f.post('pm', `${P()}/instructions/${fromPm.body.data.id}/transitions`, { to: 'issued' })).status).toBe(200);
    // The client and the contractor still cannot write instructions.
    for (const who of ['client', 'contractor']) expect((await f.post(who, `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-03', body: 'Not theirs to write' })).status).toBe(403);
  });
});
