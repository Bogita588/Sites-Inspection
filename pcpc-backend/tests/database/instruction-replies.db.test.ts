import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { disciplines } from '../../src/database/schema/disciplines.js';
import { users } from '../../src/database/schema/users.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage } from '../setup/fake-storage.js';

let fx: Fixture;
beforeAll(async () => {
  overrideStorage(createFakeStorage());
  fx = await buildFixture();
  // The consultant is the project's quantity surveyor.
  const [qs] = await db.select().from(disciplines).where(eq(disciplines.key, 'quantity_surveying'));
  await db.update(users).set({ primaryDisciplineId: qs!.id }).where(eq(users.id, fx.ids['consultant']!));
});
afterAll(() => overrideStorage(null));

const P = () => `/projects/${fx.projectId}/instructions`;
async function made(title: string, acknowledge = true): Promise<string> {
  const created = await fx.post('consultant', P(), { instructionType: 'work_sequence', dueDate: '2027-02-01', title, body: `${title}: do it` });
  expect(created.status).toBe(201);
  const id = created.body.data.id as string;
  expect((await fx.post('consultant', `${P()}/${id}/transitions`, { to: 'issued' })).status).toBe(200);
  if (acknowledge) expect((await fx.post('contractor', `${P()}/${id}/transitions`, { to: 'acknowledged' })).status).toBe(200);
  return id;
}
const reply = (who: string, id: string, body: object) => fx.post(who, `${P()}/${id}/replies`, body);
const decide = (who: string, id: string, replyId: string, body: object) => fx.post(who, `${P()}/${id}/replies/${replyId}/decision`, body);
type Listed = { id: string; type: string; status: string; amount: string | null; reviewers: { userId: string; required: boolean; decision: string | null; note: string | null }[]; canDecide: boolean }[];
const list = async (who: string, id: string) => (await fx.get(who, `${P()}/${id}/replies`)).body.data as Listed;

describe('the contractor replies after acknowledging', () => {
  it('cannot before acknowledging, nor after it is closed, and only the contractor replies', async () => {
    const early = await made('Not yet', false);
    expect((await reply('contractor', early, { type: 'revision', body: 'The drawing is wrong' })).status).toBe(409);
    const id = await made('Replies');
    for (const who of ['pm', 'consultant', 'cow', 'client']) expect((await reply(who, id, { type: 'revision', body: 'Not mine to say' })).status, who).toBe(403);
    expect((await reply('contractor', id, { type: 'revision', body: 'The drawing is wrong' })).status).toBe(201);
    expect((await fx.post('pm', `${P()}/${id}/transitions`, { to: 'completed', comment: 'Seen in person' })).status).toBe(200);
    expect((await reply('contractor', id, { type: 'information', body: 'One more thing' })).status).toBe(409);
  });

  it('needs the amount for a cost change and the date for more time, and real words', async () => {
    const id = await made('Validation');
    expect((await reply('contractor', id, { type: 'cost_change', body: 'Extra steel is needed' })).status).toBe(400);
    expect((await reply('contractor', id, { type: 'cost_change', body: 'Extra steel is needed', amount: 0 })).status).toBe(400);
    expect((await reply('contractor', id, { type: 'time_change', body: 'Rain delays the pour' })).status).toBe(400);
    expect((await reply('contractor', id, { type: 'revision', body: 'ab' })).status).toBe(400);
    expect((await reply('contractor', id, { type: 'surprise', body: 'Something else' })).status).toBe(400);
    expect((await reply('contractor', id, { type: 'cost_change', body: 'Extra steel is needed', amount: 45000.5 })).status).toBe(201);
    expect((await reply('contractor', id, { type: 'time_change', body: 'Rain delays the pour', newDueDate: '2027-03-01' })).status).toBe(201);
    expect((await list('contractor', id)).map((entry) => entry.amount)).toContain('45000.50');
  });
});

describe('who a reply is directed to, and who answers', () => {
  it('sends a revision to the drafter, who may accept it; nobody else directed, but the project manager may answer too', async () => {
    const id = await made('Revision');
    const sent = await reply('contractor', id, { type: 'revision', body: 'The detail cannot be built as drawn' });
    const replyId = sent.body.data.id as string;
    const seen = (await list('contractor', id))[0]!;
    expect(seen.reviewers.map((entry) => entry.userId)).toContain(fx.ids['consultant']);
    expect(seen.canDecide).toBe(false);
    expect((await list('consultant', id))[0]!.canDecide).toBe(true);
    expect((await decide('contractor', id, replyId, { decision: 'accepted' })).status).toBe(403);
    expect((await decide('client', id, replyId, { decision: 'accepted' })).status).toBe(403);
    expect((await decide('cow', id, replyId, { decision: 'accepted' })).status).toBe(403);
    expect((await decide('consultant', id, replyId, { decision: 'accepted', note: 'Use the revised detail' })).body.data.status).toBe('accepted');
  });

  it('lets the project manager answer a reply that was not directed to them, and records it as theirs', async () => {
    const id = await made('Manager answers');
    const replyId = (await reply('contractor', id, { type: 'information', body: 'Which grade of concrete?' })).body.data.id as string;
    const answered = await decide('pm', id, replyId, { decision: 'accepted', note: 'C30' });
    expect(answered.status).toBe(200);
    const row = (await list('contractor', id))[0]!;
    expect(row.status).toBe('accepted');
    expect(row.reviewers.find((entry) => entry.userId === fx.ids['pm'])).toMatchObject({ decision: 'accepted', note: 'C30', required: false });
  });

  it('needs the quantity surveyor to agree to a cost change: the project manager cannot accept it alone', async () => {
    const id = await made('Cost');
    const replyId = (await reply('contractor', id, { type: 'cost_change', body: 'Extra steel is needed', amount: 120000 })).body.data.id as string;
    const directed = (await list('contractor', id))[0]!.reviewers;
    expect(directed.find((entry) => entry.userId === fx.ids['consultant'])?.required).toBe(true);
    expect((await decide('pm', id, replyId, { decision: 'accepted' })).body.data.status).toBe('pending');
    expect((await decide('consultant', id, replyId, { decision: 'accepted', note: 'Within the contingency' })).body.data.status).toBe('accepted');
  });

  it('stands as declined or as needing more information, with the reason the contractor reads', async () => {
    const id = await made('Declined');
    const replyId = (await reply('contractor', id, { type: 'time_change', body: 'Rain delays the pour', newDueDate: '2027-03-01' })).body.data.id as string;
    expect((await decide('pm', id, replyId, { decision: 'declined' })).status).toBe(400);
    expect((await decide('pm', id, replyId, { decision: 'needs_info', note: 'Send the weather records' })).body.data.status).toBe('needs_info');
    expect((await decide('pm', id, replyId, { decision: 'declined', note: 'The date stands' })).body.data.status).toBe('declined');
    const seen = (await list('contractor', id))[0]!;
    expect(seen.status).toBe('declined');
    expect(seen.reviewers.find((entry) => entry.userId === fx.ids['pm'])?.note).toBe('The date stands');
  });

  it('keeps it all on the instruction history, and stops answers once the instruction is closed', async () => {
    const id = await made('History');
    const replyId = (await reply('contractor', id, { type: 'cost_change', body: 'Extra steel is needed', amount: 5000 })).body.data.id as string;
    await decide('consultant', id, replyId, { decision: 'accepted', note: 'Agreed' });
    const history = JSON.stringify((await fx.get('contractor', `${P()}/${id}/history`)).body);
    expect(history).toContain('instruction.reply_added');
    expect(history).toContain('instruction.reply_decided');
    expect(history).toContain('Cost will change (5000.00): Extra steel is needed');
    expect((await fx.post('pm', `${P()}/${id}/transitions`, { to: 'completed', comment: 'Seen in person' })).status).toBe(200);
    expect((await decide('pm', id, replyId, { decision: 'declined', note: 'Too late' })).status).toBe(409);
  });
});
