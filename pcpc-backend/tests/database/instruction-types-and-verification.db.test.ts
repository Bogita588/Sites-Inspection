import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { seedReferenceData } from '../../src/database/seeds/seed.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { instructions } from '../../src/database/schema/site-operations.js';
import { withTransaction } from '../../src/database/transaction.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { INSTRUCTION_TYPES } from '../../src/shared/constants/database.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
let storage: FakeStorage;

beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  f = await buildFixture();
  return () => overrideStorage(null);
});

const P = () => `/projects/${f.projectId}`;
const draft = (over: object = {}) => ({ instructionType: 'defect_rectification', dueDate: '2027-02-01', title: 'Repair column C4', body: 'Break out and repair the honeycombed concrete', ...over });
const move = (who: string, id: string, to: string, comment?: string, project = f.projectId) => f.post(who, `/projects/${project}/instructions/${id}/transitions`, { to, comment });

/** An instruction the contractor has finished and submitted, so verification can start. */
async function submitted(over: object = {}, project = f.projectId, as = 'consultant'): Promise<string> {
  const created = await f.post(as, `/projects/${project}/instructions`, draft(over));
  expect(created.status, 'create').toBe(201);
  const id = created.body.data.id as string;
  for (const [who, to] of [[as, 'issued'], ['contractor', 'acknowledged'], ['contractor', 'in_progress'], ['contractor', 'submitted_for_verification']] as const) {
    expect((await move(who, id, to, to === 'submitted_for_verification' ? 'Work done as instructed' : undefined, project)).status, `${who} -> ${to}`).toBe(200);
  }
  return id;
}

/** Attaches one photo to an instruction as this person, and confirms the upload arrived. */
async function attach(who: string, instructionId: string): Promise<void> {
  const registered = await f.post(who, `${P()}/attachments`, { entityType: 'instruction', entityId: instructionId, filename: `${who}-evidence.jpg`, mimeType: 'image/jpeg', sizeBytes: 2048 });
  expect(registered.status, `${who} registers a file`).toBe(201);
  const id = registered.body.data.attachment.id as string;
  const [row] = await db.select().from(attachments).where(eq(attachments.id, id));
  storage.simulateUpload(row!.storageKey, 2048);
  expect((await f.post(who, `${P()}/attachments/${id}/confirm`)).status, `${who} confirms`).toBe(200);
}

describe('what an instruction is for', () => {
  it('is one of the nine types or the person\'s own text, and a due date must be given', async () => {
    expect((await f.post('consultant', `${P()}/instructions`, draft({ instructionType: undefined }))).status).toBe(400);
    expect((await f.post('consultant', `${P()}/instructions`, draft({ instructionType: 'g' }))).status).toBe(400);
    // Anything longer is the person's own type ("Other"), kept as written.
    const own = await f.post('consultant', `${P()}/instructions`, draft({ instructionType: ' Procurement   of materials ' }));
    expect(own.status).toBe(201);
    expect(own.body.data.instructionType).toBe('Procurement of materials');
    expect((await f.post('consultant', `${P()}/instructions`, draft({ instructionType: 'Design Change' }))).body.data.instructionType).toBe('design_change');
    expect((await f.post('consultant', `${P()}/instructions`, draft({ dueDate: undefined }))).status).toBe(400);
    expect((await f.post('consultant', `${P()}/instructions`, draft({ dueDate: 'next week' }))).status).toBe(400);
    for (const type of INSTRUCTION_TYPES) {
      const made = await f.post('consultant', `${P()}/instructions`, draft({ instructionType: type }));
      expect(made.status, type).toBe(201);
      expect(made.body.data.instructionType, type).toBe(type);
    }
  });

  it('is the clerk of works\' and the project manager\'s to write as well, with the same type and due date, but not the client\'s or the contractor\'s', async () => {
    expect((await f.post('cow', `${P()}/instructions`, draft())).status).toBe(201);
    expect((await f.post('cow', `${P()}/instructions`, draft({ dueDate: undefined }))).status).toBe(400);
    expect((await f.post('pm', `${P()}/instructions`, draft())).status).toBe(201);
    for (const who of ['client', 'contractor']) expect((await f.post(who, `${P()}/instructions`, draft())).status, who).toBe(403);
  });

  it('keeps its deadline: a draft can have it changed, never removed', async () => {
    const made = await f.post('consultant', `${P()}/instructions`, draft());
    const path = `${P()}/instructions/${made.body.data.id}`;
    expect((await f.patch('consultant', path, { expectedVersion: made.body.data.version, dueDate: null })).status).toBe(400);
    const moved = await f.patch('consultant', path, { expectedVersion: made.body.data.version, dueDate: '2027-03-01' });
    expect(moved.status).toBe(200);
    expect(moved.body.data.dueDate).toBe('2027-03-01');
  });

  it('is fixed once issued: a draft is edited directly, an issued one only by an amendment that says why', async () => {
    const made = await f.post('consultant', `${P()}/instructions`, draft({ instructionType: 'work_sequence' }));
    const id = made.body.data.id as string;
    const changeType = (extra: object = {}) => f.post('consultant', `${P()}/instructions/${id}/amendments`, { expectedVersion: 1, instructionType: 'design_change', ...extra });
    expect((await changeType({ reason: 'Not issued yet' })).status).toBe(409);
    expect((await move('consultant', id, 'issued')).status).toBe(200);
    const issued = await f.get('consultant', `${P()}/instructions/${id}`);
    expect((await f.patch('consultant', `${P()}/instructions/${id}`, { expectedVersion: issued.body.data.version, instructionType: 'design_change' })).status).toBe(409);
    expect((await changeType({ expectedVersion: issued.body.data.version })).status).toBe(400);
    const amended = await f.post('consultant', `${P()}/instructions/${id}/amendments`, { expectedVersion: issued.body.data.version, instructionType: 'design_change', reason: 'The slab thickness changes, so this is a design change' });
    expect(amended.status).toBe(200);
    expect(amended.body.data).toMatchObject({ instructionType: 'design_change', amendmentCount: 1 });
    const history = (await f.get('contractor', `${P()}/instructions/${id}/history`)).body.data as { action: string; comment: string | null }[];
    expect(history.at(-1)).toMatchObject({ action: 'instruction.amended', comment: 'The slab thickness changes, so this is a design change' });
  });

  it('may be missing on an instruction written before types existed, which still reads and moves', async () => {
    const made = await f.post('consultant', `${P()}/instructions`, draft());
    await db.update(instructions).set({ instructionType: null }).where(eq(instructions.id, made.body.data.id));
    const read = await f.get('contractor', `${P()}/instructions`);
    expect(read.status).toBe(200);
    expect(await f.get('consultant', `${P()}/instructions/${made.body.data.id}`)).toMatchObject({ status: 200 });
    expect((await move('consultant', made.body.data.id, 'issued')).status).toBe(200);
  });
});

describe('pausing an instruction', () => {
  it('is called "paused", and is for those who may issue; the contractor cannot pause the work themselves', async () => {
    const made = await f.post('consultant', `${P()}/instructions`, draft());
    const open = made.body.data.id as string;
    expect((await move('consultant', open, 'issued')).status).toBe(200);
    expect((await move('contractor', open, 'paused')).status).toBe(403);
    expect((await move('consultant', open, 'on_hold')).status).toBe(409);
    const paused = await move('consultant', open, 'paused', 'Waiting for the revised drawing');
    expect(paused.status).toBe(200);
    expect(paused.body.data.status).toBe('paused');
    expect((await move('consultant', open, 'in_progress', 'Drawing received')).status).toBe(200);
  });

  it('is what "on hold" becomes when the reference data is loaded, so old instructions keep working', async () => {
    const made = await f.post('consultant', `${P()}/instructions`, draft());
    const id = made.body.data.id as string;
    expect((await move('consultant', id, 'issued')).status).toBe(200);
    await db.update(instructions).set({ status: 'on_hold' }).where(eq(instructions.id, id));
    await withTransaction((tx) => seedReferenceData(tx));
    expect((await f.get('contractor', `${P()}/instructions/${id}`)).body.data.status).toBe('paused');
    expect((await move('consultant', id, 'in_progress')).status).toBe(200);
  });
});

describe('verifying finished work: the clerk of works on site, then the project manager', () => {
  it('has the clerk of works verify on site, with what they checked and their own evidence', async () => {
    const id = await submitted();
    expect((await move('cow', id, 'site_verified')).status).toBe(400);
    expect((await move('cow', id, 'site_verified', 'Checked on site')).status).toBe(400); // no evidence yet
    await attach('contractor', id);
    expect((await move('cow', id, 'site_verified', 'The contractor attached a photo, not me')).status).toBe(400);
    await attach('cow', id);
    expect((await move('cow', id, 'site_verified', 'ok')).status).toBe(400);
    const done = await move('cow', id, 'site_verified', 'Repair checked against the drawing: sound, flush and cured');
    expect(done.status).toBe(200);
    expect(done.body.data.status).toBe('site_verified');
  });

  it('then has the project manager verify and close it, which the clerk of works cannot do', async () => {
    const id = await submitted();
    await attach('cow', id);
    await move('cow', id, 'site_verified', 'Checked on site and found sound');
    expect((await move('cow', id, 'completed', 'I close it too')).status).toBe(403);
    expect((await move('mce', id, 'completed', 'I close it')).status).toBe(403);
    const closed = await move('pm', id, 'completed');
    expect(closed.status).toBe(200);
    expect(closed.body.data.status).toBe('completed');
  });

  it('lets nobody else verify: not the contractor, the client, a consultant or the main consultant', async () => {
    const id = await submitted();
    await attach('contractor', id);
    for (const who of ['contractor', 'client', 'consultant', 'mce', 'ict']) {
      for (const to of ['site_verified', 'completed']) {
        if (who === 'consultant' && to === 'completed') continue; // the author may close their own instruction
        const response = await move(who, id, to, 'Checked everything on site');
        expect(response.status, `${who} -> ${to}`).toBeGreaterThanOrEqual(403);
        expect(response.status, `${who} -> ${to}`).toBeLessThan(500);
      }
    }
    expect((await f.get('consultant', `${P()}/instructions/${id}`)).body.data.status).toBe('submitted_for_verification');
  });

  it('lets either verifier send the work back to the contractor, but only with a reason, and not anyone else', async () => {
    const first = await submitted();
    expect((await move('cow', first, 'in_progress')).status).toBe(400);
    expect((await move('contractor', first, 'in_progress', 'I send it back to myself')).status).toBe(403);
    expect((await move('consultant', first, 'in_progress', 'Not mine to send back')).status).toBe(403);
    expect((await move('cow', first, 'in_progress', 'The finish is still rough on the east face')).status).toBe(200);

    const second = await submitted();
    await attach('cow', second);
    await move('cow', second, 'site_verified', 'Checked on site and found sound');
    expect((await move('pm', second, 'in_progress')).status).toBe(400);
    const back = await move('pm', second, 'in_progress', 'Test results are missing, so it goes back');
    expect(back.status).toBe(200);
    expect(back.body.data.status).toBe('in_progress');
  });

  it('lets the project manager close it directly only with a reason while there is a clerk of works', async () => {
    const id = await submitted();
    expect((await move('pm', id, 'completed')).status).toBe(400);
    expect((await move('pm', id, 'completed', 'ok')).status).toBe(400);
    const done = await move('pm', id, 'completed', 'Verified in person; the clerk of works was away this week');
    expect(done.status).toBe(200);
    expect(done.body.data.status).toBe('completed');
  });

  it('keeps who did each step, and what they said, in the history the contractor reads', async () => {
    const id = await submitted();
    await attach('cow', id);
    await move('cow', id, 'site_verified', 'Checked on site and found sound');
    await move('pm', id, 'completed', 'Accepted');
    const history = (await f.get('contractor', `${P()}/instructions/${id}/history`)).body.data as { action: string; actorUserId: string; comment: string | null }[];
    const verified = history.find((entry) => entry.action === 'instruction.site_verified');
    expect(verified).toMatchObject({ actorUserId: f.ids['cow'], comment: 'Checked on site and found sound' });
    expect(history.find((entry) => entry.action === 'instruction.completed')).toMatchObject({ actorUserId: f.ids['pm'], comment: 'Accepted' });
  });
});

describe('a project with no clerk of works', () => {
  let other = '';

  beforeAll(async () => {
    const orgs = (await f.get('ict', `/projects/${f.projectId}`)).body.data.organisations as { organisationId: string; projectRole: string; id: string }[];
    const created = await f.post('ict', '/projects', { reference: 'PRJ-T-002', name: 'No clerk of works', lifecyclePhase: 'in_progress' });
    expect(created.status).toBe(201);
    other = created.body.data.id as string;
    // Creating the project already put the client and PLENG (the manager's organisation) on it; only the contractor is added here.
    const link: Record<string, string> = {};
    const onOther = (await f.get('ict', `/projects/${other}`)).body.data.organisations as { id: string; projectRole: string }[];
    link['consultant'] = onOther.find((o) => o.projectRole === 'consultant')!.id;
    const contractorOrganisation = orgs.find((o) => o.projectRole === 'contractor')!;
    const linked = await f.post('ict', `/projects/${other}/organisations`, { organisationId: contractorOrganisation.organisationId, projectRole: 'contractor' });
    expect(linked.status).toBe(201);
    link['contractor'] = linked.body.data.id as string;
    for (const [key, roleKey, org] of [['consultant', 'consultant', 'consultant'], ['contractor', 'contractor_representative', 'contractor']] as const) {
      expect((await f.post('ict', `/projects/${other}/members`, { userId: f.ids[key], roleKey, projectOrganisationId: link[org] })).status, `add ${key}`).toBe(201);
    }
  });

  it('has the project manager verify and close the work directly, with no reason needed', async () => {
    const id = await submitted({}, other);
    const closed = await move('pm', id, 'completed', undefined, other);
    expect(closed.status).toBe(200);
    expect(closed.body.data.status).toBe('completed');
  });

  it('still sends work back only with a reason', async () => {
    const id = await submitted({}, other);
    expect((await move('pm', id, 'in_progress', undefined, other)).status).toBe(400);
    expect((await move('pm', id, 'in_progress', 'The finish is not acceptable', other)).status).toBe(200);
  });
});
