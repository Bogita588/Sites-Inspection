import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { notifications } from '../../src/database/schema/notifications.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage } from '../setup/fake-storage.js';

let f: Fixture;
beforeAll(async () => {
  overrideStorage(createFakeStorage());
  f = await buildFixture();
});
afterAll(() => overrideStorage(null));

const P = () => `/projects/${f.projectId}`;
const suggest = async () => (await f.post('client', `${P()}/suggestions`, { description: 'Please add a ramp at the clinic entrance' })).body.data.id as string;
const decide = (id: string, body: object) => f.post('pm', `${P()}/suggestions/${id}/decision`, body);
const waiting = async (who: string) => ((await f.get(who, '/me/overview')).body.data as { projects: { projectId: string; awaitingYou: number }[] }).projects.find((p) => p.projectId === f.projectId)!.awaitingYou;
const told = async (who: string, id: string) => (await db.select().from(notifications).where(and(eq(notifications.userId, f.ids[who]!), eq(notifications.entityId, id), eq(notifications.event, 'suggestion.assigned')))).length;

describe('the project manager directs an approved suggestion to a consultant', () => {
  it('waits on the consultant it was directed to, who is told, until the instruction is written', async () => {
    const pm0 = await waiting('pm');
    const c0 = await waiting('consultant');
    const id = await suggest();
    expect(await waiting('pm')).toBe(pm0 + 1);
    const done = await decide(id, { decision: 'accepted', writerId: f.ids['consultant'] });
    expect(done.status).toBe(200);
    expect(done.body.data.writerId).toBe(f.ids['consultant']);
    expect(await waiting('pm')).toBe(pm0);
    expect(await waiting('consultant')).toBe(c0 + 1);
    expect(await told('consultant', id)).toBe(1);
    const written = await f.post('consultant', `${P()}/instructions`, { instructionType: 'design_change', dueDate: '2027-03-01', title: 'Ramp', body: 'Build the ramp.', suggestionId: id });
    expect(written.status).toBe(201);
    expect(await waiting('consultant')).toBe(c0);
  });

  it('waits on the project manager when nobody is named, and the manager may direct it later or take it back', async () => {
    const pm0 = await waiting('pm');
    const c0 = await waiting('consultant');
    const id = await suggest();
    expect((await decide(id, { decision: 'accepted' })).status).toBe(200);
    expect(await waiting('pm')).toBe(pm0 + 1);
    expect((await f.post('pm', `${P()}/suggestions/${id}/writer`, { writerId: f.ids['consultant'] })).status).toBe(200);
    expect(await waiting('pm')).toBe(pm0);
    expect(await waiting('consultant')).toBe(c0 + 1);
    expect((await f.post('pm', `${P()}/suggestions/${id}/writer`, { writerId: null })).status).toBe(200);
    expect(await waiting('consultant')).toBe(c0);
    expect(await waiting('pm')).toBe(pm0 + 1);
  });

  it('refuses a person who cannot write instructions, a suggestion not approved, one already written, and anyone but the manager', async () => {
    const id = await suggest();
    expect((await decide(id, { decision: 'accepted', writerId: f.ids['client'] })).status).toBe(400);
    expect((await decide(id, { decision: 'declined', reason: 'Out of scope', writerId: f.ids['consultant'] })).status).toBe(400);
    expect((await f.post('pm', `${P()}/suggestions/${id}/writer`, { writerId: f.ids['consultant'] })).status).toBe(409);
    expect((await decide(id, { decision: 'accepted' })).status).toBe(200);
    expect((await f.post('consultant', `${P()}/suggestions/${id}/writer`, { writerId: f.ids['consultant'] })).status).toBe(403);
    await f.post('pm', `${P()}/instructions`, { instructionType: 'design_change', dueDate: '2027-03-01', title: 'Ramp', body: 'Build the ramp.', suggestionId: id });
    expect((await f.post('pm', `${P()}/suggestions/${id}/writer`, { writerId: f.ids['consultant'] })).status).toBe(409);
  });
});
