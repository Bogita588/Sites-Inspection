import { beforeAll, describe, expect, it } from 'vitest';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
beforeAll(async () => {
  fx = await buildFixture();
});

const sug = () => `/projects/${fx.projectId}/suggestions`;
const ins = () => `/projects/${fx.projectId}/instructions`;
const INS = (over: object = {}) => ({ body: 'Relocate the entrance ramp to the east side as the client asked', instructionType: 'design_change', dueDate: '2026-12-15', ...over });
async function suggestion(decision?: 'accepted' | 'noted' | 'declined') {
  const id = (await fx.post('client', sug(), { description: 'Move the entrance ramp to the east side' })).body.data.id as string;
  if (decision) expect((await fx.post('pm', `${sug()}/${id}/decision`, { decision, reason: 'Considered' })).status).toBe(200);
  return id;
}

describe('an instruction written from an accepted suggestion', () => {
  it('is linked to it, and the suggestion itself is left exactly as the project manager decided it', async () => {
    const id = await suggestion('accepted');
    const before = (await fx.get('pm', `${sug()}/${id}`)).body.data;
    const created = await fx.post('consultant', ins(), INS({ suggestionId: id }));
    expect(created.status).toBe(201);
    expect(created.body.data.suggestionId).toBe(id);
    const after = (await fx.get('pm', `${sug()}/${id}`)).body.data;
    expect(after).toEqual(before);
  });

  it('can be written by the project manager and the clerk of works too, and more than one can come from the same suggestion', async () => {
    const id = await suggestion('accepted');
    for (const who of ['pm', 'cow', 'consultant']) expect((await fx.post(who, ins(), INS({ suggestionId: id }))).status, who).toBe(201);
    const list = (await fx.get('pm', ins())).body.data as { suggestionId: string | null }[];
    expect(list.filter((entry) => entry.suggestionId === id)).toHaveLength(3);
  });

  it('is refused for a suggestion that is still waiting, noted or declined', async () => {
    for (const decision of [undefined, 'noted', 'declined'] as const) {
      const id = await suggestion(decision);
      const response = await fx.post('consultant', ins(), INS({ suggestionId: id }));
      expect(response.status, String(decision)).toBe(400);
      expect(response.body.error.message).toMatch(/accepted suggestion/);
    }
  });

  it('is refused for a suggestion that is not in this project', async () => {
    const response = await fx.post('consultant', ins(), INS({ suggestionId: '0197a0a0-0000-7000-8000-000000000000' }));
    expect(response.status).toBe(400);
  });

  it('is not made by accepting: deciding creates no instruction on its own', async () => {
    const before = (await fx.get('pm', ins())).body.data.length;
    await suggestion('accepted');
    expect((await fx.get('pm', ins())).body.data.length).toBe(before);
  });

  it('cannot be written by the client, whose suggestion it is', async () => {
    const id = await suggestion('accepted');
    expect((await fx.post('client', ins(), INS({ suggestionId: id }))).status).toBe(403);
  });

  it('can still be a follow-up of an earlier instruction as well', async () => {
    const id = await suggestion('accepted');
    const first = await fx.post('consultant', ins(), INS({ suggestionId: id }));
    await fx.post('consultant', `${ins()}/${first.body.data.id}/transitions`, { to: 'issued' });
    const follow = await fx.post('pm', ins(), INS({ suggestionId: id, followsInstructionId: first.body.data.id }));
    expect(follow.status).toBe(201);
    expect(follow.body.data).toMatchObject({ suggestionId: id, followsInstructionId: first.body.data.id });
  });
});
