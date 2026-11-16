import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { instructions } from '../../src/database/schema/site-operations.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
beforeAll(async () => {
  fx = await buildFixture();
});
const P = () => `/projects/${fx.projectId}`;
const field = (value: unknown, key: string): unknown => (value as Record<string, unknown>)[key];
const auditFor = (entityId: string, action: string) =>
  db.select().from(auditLogs).where(and(eq(auditLogs.entityId, entityId), eq(auditLogs.action, action)));

describe('editing an observation', () => {
  let id: string;
  let version: number;

  it('creates a new version, and records before and after with the reason', async () => {
    const created = await fx.post('consultant', `${P()}/observations`, { description: 'Crack at the base of column C4', visibility: 'all_parties', locationText: 'Level 3' });
    id = created.body.data.id;
    version = created.body.data.version;

    const edited = await fx.patch('consultant', `${P()}/observations/${id}`, { expectedVersion: version, description: 'Crack, 2 mm wide, at the base of column C4', locationText: 'Level 3, grid C4', reason: 'Measured it' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.version).toBe(version + 1);
    expect(edited.body.data.locationText).toBe('Level 3, grid C4');

    const [entry] = await auditFor(id, 'observation.updated');
    expect(entry!.reason).toBe('Measured it');
    expect(field(entry!.previousValue, 'description')).toBe('Crack at the base of column C4');
    expect(field(entry!.newValue, 'description')).toBe('Crack, 2 mm wide, at the base of column C4');
    expect(field(entry!.previousValue, 'locationText')).toBe('Level 3');
    version = edited.body.data.version;
  });

  it('leaves no new version and no history when nothing really changes', async () => {
    const same = await fx.patch('consultant', `${P()}/observations/${id}`, { expectedVersion: version, description: 'Crack, 2 mm wide, at the base of column C4' });
    expect(same.status).toBe(200);
    expect(same.body.data.version).toBe(version);
    expect(await auditFor(id, 'observation.updated')).toHaveLength(1);
  });

  it('refuses a stale version instead of overwriting someone else\'s change', async () => {
    const stale = await fx.patch('consultant', `${P()}/observations/${id}`, { expectedVersion: version - 1, description: 'An older view of the same crack' });
    expect(stale.status).toBe(409);
    const fresh = await fx.get('consultant', `${P()}/observations/${id}`);
    expect(fresh.body.data.description).toBe('Crack, 2 mm wide, at the base of column C4');
  });

  it('is refused for a colleague, even one who writes observations (the clerk of works cannot edit a consultant\'s); the author can clear a field with null', async () => {
    const byCow = await fx.patch('cow', `${P()}/observations/${id}`, { expectedVersion: version, locationText: null });
    expect(byCow.status).toBe(403);
    const byAuthor = await fx.patch('consultant', `${P()}/observations/${id}`, { expectedVersion: version, locationText: null });
    expect(byAuthor.status).toBe(200);
    expect(byAuthor.body.data.locationText).toBeNull();
  });

  it('is refused for everyone who only reads: the project manager, the main consultant, the contractor and the client', async () => {
    for (const who of ['pm', 'mce', 'contractor', 'client']) {
      const response = await fx.patch(who, `${P()}/observations/${id}`, { expectedVersion: 1, description: 'Trying to change this' });
      expect([403, 404], who).toContain(response.status);
    }
  });

  it('rejects an empty edit and an unknown discipline', async () => {
    expect((await fx.patch('consultant', `${P()}/observations/${id}`, { expectedVersion: 1 })).status).toBe(400);
    const current = (await fx.get('consultant', `${P()}/observations/${id}`)).body.data;
    expect((await fx.patch('consultant', `${P()}/observations/${id}`, { expectedVersion: current.version, disciplineKey: 'not-a-discipline' })).status).toBe(400);
  });
});

describe('amending an issued instruction', () => {
  let instruction: { id: string; version: number };

  beforeAll(async () => {
    const created = await fx.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', title: 'Use 25 mm cover to the slab reinforcement', body: 'Provide 25 mm cover to all slab reinforcement', priority: 'medium', dueDate: '2030-06-01' });
    const issued = await fx.post('consultant', `${P()}/instructions/${created.body.data.id}/transitions`, { to: 'issued' });
    expect(issued.status).toBe(200);
    instruction = { id: created.body.data.id, version: issued.body.data.version };
  });

  it('changes the instruction before it is acknowledged, counts the amendment, and records the reason with before and after', async () => {
    const response = await fx.post('consultant', `${P()}/instructions/${instruction.id}/amendments`, { expectedVersion: instruction.version, reason: 'Structural engineer revised the cover', body: 'Provide 30 mm cover to all slab reinforcement' });
    expect(response.status).toBe(200);
    expect(response.body.data.body).toBe('Provide 30 mm cover to all slab reinforcement');
    expect(response.body.data.amendmentCount).toBe(1);
    expect(response.body.data.status).toBe('issued');
    instruction.version = response.body.data.version;

    const [entry] = await auditFor(instruction.id, 'instruction.amended');
    expect(entry!.reason).toBe('Structural engineer revised the cover');
    expect(field(entry!.previousValue, 'body')).toBe('Provide 25 mm cover to all slab reinforcement');
    expect(field(entry!.newValue, 'body')).toBe('Provide 30 mm cover to all slab reinforcement');
  });

  it('is visible to the contractor in the instruction\'s history, with the reason', async () => {
    const history = await fx.get('contractor', `${P()}/instructions/${instruction.id}/history`);
    expect(history.status).toBe(200);
    const text = JSON.stringify(history.body.data);
    expect(text).toContain('instruction.amended');
    expect(text).toContain('Structural engineer revised the cover');
  });

  it('needs a real reason and a real change', async () => {
    const base = { expectedVersion: instruction.version };
    expect((await fx.post('consultant', `${P()}/instructions/${instruction.id}/amendments`, { ...base, title: 'No reason given here' })).status).toBe(400);
    expect((await fx.post('consultant', `${P()}/instructions/${instruction.id}/amendments`, { ...base, reason: 'ok', title: 'Reason too short' })).status).toBe(400);
    expect((await fx.post('consultant', `${P()}/instructions/${instruction.id}/amendments`, { ...base, reason: 'A proper reason but no change' })).status).toBe(400);
    const same = await fx.post('consultant', `${P()}/instructions/${instruction.id}/amendments`, { ...base, reason: 'Sending the same text again', body: 'Provide 30 mm cover to all slab reinforcement' });
    expect(same.status).toBe(400);
  });

  it('is refused for a stale version', async () => {
    const stale = await fx.post('consultant', `${P()}/instructions/${instruction.id}/amendments`, { expectedVersion: 1, reason: 'Based on an old copy', title: 'Another title for it' });
    expect(stale.status).toBe(409);
  });

  it('belongs to the person who wrote the instruction, not the project manager, the contractor, the client or a colleague', async () => {
    for (const who of ['contractor', 'client', 'pm', 'mce']) {
      const response = await fx.post(who, `${P()}/instructions/${instruction.id}/amendments`, { expectedVersion: instruction.version, reason: 'Trying to change it', title: 'Changed by the wrong role' });
      expect(response.status, who).toBe(403);
    }
    // The clerk of works writes instructions too, but may not edit one a consultant wrote: only its author can.
    const byCow = await fx.post('cow', `${P()}/instructions/${instruction.id}/amendments`, { expectedVersion: instruction.version, reason: 'Programme change agreed with the client', dueDate: '2030-07-01' });
    expect(byCow.status).toBe(403);
    const byAuthor = await fx.post('consultant', `${P()}/instructions/${instruction.id}/amendments`, { expectedVersion: instruction.version, reason: 'Programme change agreed with the client', dueDate: '2030-07-01' });
    expect(byAuthor.status).toBe(200);
    expect(byAuthor.body.data.amendmentCount).toBe(2);
    instruction.version = byAuthor.body.data.version;
  });

  it('is no longer possible once the contractor has acknowledged it: a follow-up is issued instead', async () => {
    expect((await fx.post('contractor', `${P()}/instructions/${instruction.id}/transitions`, { to: 'acknowledged' })).status).toBe(200);
    const current = (await fx.get('consultant', `${P()}/instructions/${instruction.id}`)).body.data;
    const refused = await fx.post('consultant', `${P()}/instructions/${instruction.id}/amendments`, { expectedVersion: current.version, reason: 'Trying to change it after the contractor acknowledged', body: 'Provide 35 mm cover to all slab reinforcement' });
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toMatch(/follow-up/i);
    expect((await fx.post('cow', `${P()}/instructions/${instruction.id}/amendments`, { expectedVersion: current.version, reason: 'Nor can the clerk of works', body: 'Provide 35 mm cover to all slab reinforcement' })).status).toBe(409);

    const followUp = await fx.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2030-08-01', body: 'Provide 35 mm cover instead, as follow-up to the earlier instruction', followsInstructionId: instruction.id });
    expect(followUp.status).toBe(201);
    expect(followUp.body.data.followsInstructionId).toBe(instruction.id);
  });

  it('is not possible for a draft (edit it directly) or for a completed instruction', async () => {
    const draft = await fx.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'A draft instruction', body: 'Still being written' });
    const onDraft = await fx.post('consultant', `${P()}/instructions/${draft.body.data.id}/amendments`, { expectedVersion: draft.body.data.version, reason: 'Trying to amend a draft', title: 'Not allowed here' });
    expect(onDraft.status).toBe(409);

    await db.update(instructions).set({ status: 'completed' }).where(eq(instructions.id, instruction.id));
    const current = (await fx.get('consultant', `${P()}/instructions/${instruction.id}`)).body.data;
    const onDone = await fx.post('consultant', `${P()}/instructions/${instruction.id}/amendments`, { expectedVersion: current.version, reason: 'Too late to amend', title: 'Not allowed either' });
    expect(onDone.status).toBe(409);
  });
});

describe('the clerk of works writes site instructions, labelled with a discipline, and so does the project manager, a consultant too', () => {
  it('lets the clerk of works create and issue an instruction', async () => {
    const created = await fx.post('cow', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Relocate the temporary site office', body: 'Move the site office clear of the excavation zone', disciplineKey: 'architecture' });
    expect(created.status).toBe(201);
    expect(created.body.data.disciplineId).toBeTruthy();
    const issued = await fx.post('cow', `${P()}/instructions/${created.body.data.id}/transitions`, { to: 'issued' });
    expect(issued.status).toBe(200);
    expect(issued.body.data.status).toBe('issued');
  });

  it('lets the project manager write too, besides verifying and closing; the contractor and the client still cannot', async () => {
    const made = await fx.post('pm', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'The PM writes as a consultant', body: 'Written by the project manager' });
    expect(made.status).toBe(201);
    for (const who of ['contractor', 'client']) {
      expect((await fx.post(who, `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Not theirs', body: 'No' })).status, who).toBe(403);
    }
  });
});
