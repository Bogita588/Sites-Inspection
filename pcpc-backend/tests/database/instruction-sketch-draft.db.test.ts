import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { eq } from 'drizzle-orm';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';

let fx: Fixture;
let storage: FakeStorage;
let instructionId: string;

beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  fx = await buildFixture();
});
afterAll(() => overrideStorage(null));

const files = () => `/projects/${fx.projectId}/attachments`;
const listed = async (who: string) => ((await fx.get(who, `${files()}?entityType=instruction&entityId=${instructionId}`)).body.data as { id: string }[]).map((a) => a.id);

describe('a sketch on an instruction that is still a draft', () => {
  it('can be attached by its author, a clerk of works who writes from the client side, and is read by the contractor once it is issued', async () => {
    const created = await fx.post('cow', `/projects/${fx.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Sketch', body: 'Edge protection as sketched.' });
    expect(created.status).toBe(201);
    instructionId = created.body.data.id;

    const registered = await fx.post('cow', files(), { entityType: 'instruction', entityId: instructionId, filename: 'sketch-1.png', mimeType: 'image/png', sizeBytes: 4000, caption: 'Sketch' });
    expect(registered.status).toBe(201);
    const id = registered.body.data.attachment.id as string;
    const [row] = await db.select({ key: attachments.storageKey }).from(attachments).where(eq(attachments.id, id));
    storage.simulateUpload(row!.key, 4000);
    expect((await fx.post('cow', `${files()}/${id}/confirm`)).status).toBe(200);

    expect(await listed('cow')).toContain(id);
    // A draft is not an order yet: the contractor sees neither the instruction nor its sketch.
    expect((await fx.get('contractor', `${files()}?entityType=instruction&entityId=${instructionId}`)).status).toBe(404);

    expect((await fx.post('cow', `/projects/${fx.projectId}/instructions/${instructionId}/transitions`, { to: 'issued' })).status).toBe(200);
    expect(await listed('contractor')).toContain(id);
  });

  it('is not open to a client-side person who did not write the draft', async () => {
    const created = await fx.post('cow', `/projects/${fx.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Mine', body: 'Not yours.' });
    const response = await fx.post('client', files(), { entityType: 'instruction', entityId: created.body.data.id, filename: 'sketch-1.png', mimeType: 'image/png', sizeBytes: 4000 });
    expect([403, 404]).toContain(response.status);
  });
});
