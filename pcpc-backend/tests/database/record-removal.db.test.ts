import { beforeAll, describe, expect, it } from 'vitest';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
let visitId: string;
const P = () => `/projects/${fx.projectId}`;

beforeAll(async () => {
  fx = await buildFixture();
  visitId = (await fx.post('pm', `${P()}/site-visits`, { purpose: 'Removal test' })).body.data.id as string;
});

const note = async (description: string) => (await fx.post('consultant', `${P()}/observations`, { description, siteVisitId: visitId })).body.data.id as string;
const seen = async (who = 'pm') => ((await fx.get(who, `${P()}/observations`)).body.data as { id: string }[]).map((o) => o.id);

describe('removing and restoring an observation', () => {
  it('is for managers, needs a reason, hides the note, and brings it back', async () => {
    const id = await note('Wrong wall');
    const url = `${P()}/records/observation/${id}`;
    expect((await fx.post('consultant', `${url}/remove`, { reason: 'Mistake' })).status).toBe(403);
    expect((await fx.post('pm', `${url}/remove`, {})).status).toBe(400);
    expect((await fx.post('pm', `${url}/remove`, { reason: 'Written on the wrong project' })).status).toBe(200);
    expect(await seen()).not.toContain(id);
    expect((await fx.get('pm', `${P()}/observations/${id}`)).status).toBe(404);
    expect((await fx.post('pm', `${url}/remove`, { reason: 'Again' })).status).toBe(404);

    expect((await fx.get('consultant', `${P()}/removed-records`)).status).toBe(403);
    const removed = (await fx.get('mce', `${P()}/removed-records`)).body.data as { kind: string; id: string; reference: string }[];
    expect(removed).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'observation', id })]));

    expect((await fx.post('consultant', `${url}/restore`)).status).toBe(403);
    expect((await fx.post('mce', `${url}/restore`)).status).toBe(200);
    expect(await seen()).toContain(id);
    expect((await fx.post('mce', `${url}/restore`)).status).toBe(404);
  });
});

describe('removing a suggestion', () => {
  it('works the same way, and records who did it and why', async () => {
    const made = await fx.post('client', `${P()}/suggestions`, { description: 'Use a lighter paint', siteVisitId: visitId });
    expect(made.status).toBe(201);
    const id = made.body.data.id as string;
    expect((await fx.post('client', `${P()}/records/suggestion/${id}/remove`, { reason: 'Changed my mind' })).status).toBe(403);
    expect((await fx.post('pm', `${P()}/records/suggestion/${id}/remove`, { reason: 'Duplicate of another' })).status).toBe(200);
    expect(((await fx.get('pm', `${P()}/suggestions`)).body.data as { id: string }[]).map((s) => s.id)).not.toContain(id);
    const audit = JSON.stringify((await fx.get('ict', `/audit-logs?action=suggestion.removed&entityId=${id}`)).body);
    expect(audit).toContain('Duplicate of another');
    expect((await fx.post('pm', `${P()}/records/suggestion/${id}/restore`)).status).toBe(200);
    expect(((await fx.get('pm', `${P()}/suggestions`)).body.data as { id: string }[]).map((s) => s.id)).toContain(id);
  });

  it('keeps a note that an instruction was written from', async () => {
    const id = await note('Leads to an instruction');
    const instruction = await fx.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'From note', body: 'Do it', observationId: id });
    expect(instruction.status).toBe(201);
    const refused = await fx.post('pm', `${P()}/records/observation/${id}/remove`, { reason: 'Try it' });
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toMatch(/instruction/);
  });
});
