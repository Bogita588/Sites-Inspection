import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage } from '../setup/fake-storage.js';

let fx: Fixture;
beforeAll(async () => {
  overrideStorage(createFakeStorage());
  fx = await buildFixture();
});
afterAll(() => overrideStorage(null));

const P = () => `/projects/${fx.projectId}/instructions`;
async function issued(): Promise<string> {
  const made = await fx.post('consultant', P(), { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'To withdraw', body: 'Do the thing' });
  expect(made.status).toBe(201);
  const id = made.body.data.id as string;
  expect((await fx.post('consultant', `${P()}/${id}/transitions`, { to: 'issued' })).status).toBe(200);
  return id;
}
const withdraw = (who: string, id: string, comment?: string) => fx.post(who, `${P()}/${id}/transitions`, { to: 'withdrawn', ...(comment ? { comment } : {}) });

describe('withdrawing an issued instruction', () => {
  it('needs a reason, and is for the issuing side only', async () => {
    const id = await issued();
    expect((await withdraw('contractor', id, 'I do not want this')).status).toBe(403);
    expect((await withdraw('client', id, 'No')).status).toBe(403);
    expect((await withdraw('pm', id)).status).toBe(400);
    expect((await withdraw('pm', id, 'Oops')).status).toBe(400);
    expect((await withdraw('pm', id, 'Issued to the wrong contractor')).status).toBe(200);
  });

  it('lets the Project Lead withdraw, even though they cannot issue', async () => {
    const id = await issued();
    expect((await fx.post('mce', `${P()}/${id}/transitions`, { to: 'paused' })).status).toBe(403);
    expect((await withdraw('mce', id, 'Superseded by the revised drawings')).status).toBe(200);
  });

  it('keeps it: the contractor still sees it as withdrawn, with the reason in its history, and it takes no more responses', async () => {
    const id = await issued();
    expect((await withdraw('pm', id, 'Scope changed by the client')).status).toBe(200);
    const seen = await fx.get('contractor', `${P()}/${id}`);
    expect(seen.status).toBe(200);
    expect(seen.body.data.status).toBe('withdrawn');
    expect(((await fx.get('contractor', P())).body.data as { id: string }[]).map((i) => i.id)).toContain(id);
    expect(JSON.stringify((await fx.get('contractor', `${P()}/${id}/history`)).body)).toContain('Scope changed by the client');
    expect((await fx.post('contractor', `${P()}/${id}/transitions`, { to: 'acknowledged' })).status).toBe(409);
    expect((await withdraw('pm', id, 'Again, to be sure')).status).toBe(409);
  });

  it('also covers work already submitted, for the Project Lead and the project manager', async () => {
    const id = await issued();
    for (const to of ['acknowledged', 'in_progress']) expect((await fx.post('contractor', `${P()}/${id}/transitions`, { to })).status).toBe(200);
    expect((await fx.post('contractor', `${P()}/${id}/transitions`, { to: 'submitted_for_verification', comment: 'Done' })).status).toBe(200);
    expect((await withdraw('consultant', id, 'Not allowed here')).status).toBe(403);
    expect((await withdraw('mce', id, 'Work no longer needed')).status).toBe(200);
  });

  it('tells the contractor', async () => {
    const id = await issued();
    await withdraw('pm', id, 'Replaced by INS-0099');
    const items = (await fx.get('contractor', '/me/notifications?limit=50')).body.data.items as { event: string; entityId: string }[];
    expect(items.some((n) => n.event === 'instruction.withdrawn' && n.entityId === id)).toBe(true);
  });
});
