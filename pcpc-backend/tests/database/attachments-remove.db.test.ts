import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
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
  const created = await fx.post('consultant', `/projects/${fx.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Remove test', body: 'Evidence can be taken back' });
  instructionId = created.body.data.id;
  await fx.post('consultant', `/projects/${fx.projectId}/instructions/${instructionId}/transitions`, { to: 'issued' });
});
afterAll(() => overrideStorage(null));

const files = () => `/projects/${fx.projectId}/attachments`;
const move = (who: string, to: string, comment?: string) => fx.post(who, `/projects/${fx.projectId}/instructions/${instructionId}/transitions`, comment ? { to, comment } : { to });
const keyOf = async (id: string) => (await db.select({ key: attachments.storageKey }).from(attachments).where(eq(attachments.id, id)))[0]!.key;

async function attach(who: string, clientId?: string): Promise<string> {
  const registered = await fx.post(who, files(), { entityType: 'instruction', entityId: instructionId, filename: 'photo.jpg', mimeType: 'image/jpeg', sizeBytes: 2000, ...(clientId ? { clientId } : {}) });
  expect(registered.status).toBe(201);
  const id = registered.body.data.attachment.id as string;
  storage.simulateUpload(await keyOf(id), 2000);
  expect((await fx.post(who, `${files()}/${id}/confirm`)).status).toBe(200);
  return id;
}
const listed = async (who: string) => ((await fx.get(who, `${files()}?entityType=instruction&entityId=${instructionId}`)).body.data as { id: string }[]).map((a) => a.id);

describe('taking back a file', () => {
  it('lets the person who attached it remove it: it leaves the list, cannot be downloaded, and the removal is audited', async () => {
    const wrong = await attach('contractor');
    const right = await attach('contractor');
    expect(await listed('contractor')).toEqual(expect.arrayContaining([wrong, right]));
    const removed = await fx.del('contractor', `${files()}/${wrong}`);
    expect(removed.status).toBe(200);
    const after = await listed('contractor');
    expect(after).not.toContain(wrong);
    expect(after).toContain(right);
    expect((await fx.get('contractor', `${files()}/${wrong}/download`)).status).toBe(404);
    const [row] = await db.select().from(attachments).where(eq(attachments.id, wrong));
    expect(row?.deletedAt).not.toBeNull();
    // Taking it back twice is not an error that matters, but it is not found any more.
    expect((await fx.del('contractor', `${files()}/${wrong}`)).status).toBe(404);
  });

  it('is refused for anyone else, whatever their role: only the person who attached the file can remove it', async () => {
    const mine = await attach('contractor');
    for (const who of ['consultant', 'pm', 'mce', 'cow']) {
      const response = await fx.del(who, `${files()}/${mine}`);
      expect([403, 404], who).toContain(response.status);
    }
    expect(await listed('contractor')).toContain(mine);
  });

  it('frees the device id so the same photo can be registered again', async () => {
    const first = await attach('contractor', 'device-photo-1');
    expect((await fx.del('contractor', `${files()}/${first}`)).status).toBe(200);
    const again = await fx.post('contractor', files(), { entityType: 'instruction', entityId: instructionId, filename: 'photo.jpg', mimeType: 'image/jpeg', sizeBytes: 2000, clientId: 'device-photo-1' });
    expect(again.status).toBe(201);
  });

  it('locks the contractor\'s files once the work is submitted, and the clerk of works\' once they have verified', async () => {
    const contractorFile = await attach('contractor');
    expect((await move('contractor', 'acknowledged')).status).toBe(200);
    expect((await move('contractor', 'in_progress')).status).toBe(200);
    expect((await move('contractor', 'submitted_for_verification', 'Work done')).status).toBe(200);
    const locked = await fx.del('contractor', `${files()}/${contractorFile}`);
    expect(locked.status).toBe(409);
    expect(JSON.stringify(locked.body)).toMatch(/already been handed on/);

    const cowFile = await attach('cow');
    const own = await attach('cow');
    expect((await fx.del('cow', `${files()}/${own}`)).status).toBe(200);
    expect((await move('cow', 'site_verified', 'Checked the slab on site')).status).toBe(200);
    expect((await fx.del('cow', `${files()}/${cowFile}`)).status).toBe(409);
  });
});
