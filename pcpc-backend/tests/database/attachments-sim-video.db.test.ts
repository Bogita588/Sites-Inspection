import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';

const MB = 1024 * 1024;
let fx: Fixture;
let storage: FakeStorage;
let instructionId: string;
// A second instruction that only ordinary evidence goes on, so the listing tests below see just their own files.
let evidenceTargetId: string;
let observationId: string;

beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  fx = await buildFixture();
  const instruction = await fx.post('consultant', `/projects/${fx.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Replace the cracked slab', body: 'Break out and replace the cracked slab' });
  await fx.post('consultant', `/projects/${fx.projectId}/instructions/${instruction.body.data.id}/transitions`, { to: 'issued' });
  instructionId = instruction.body.data.id;
  const target = await fx.post('consultant', `/projects/${fx.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Evidence target', body: 'Holds ordinary evidence in the tests' });
  await fx.post('consultant', `/projects/${fx.projectId}/instructions/${target.body.data.id}/transitions`, { to: 'issued' });
  evidenceTargetId = target.body.data.id;
  const observation = await fx.post('consultant', `/projects/${fx.projectId}/observations`, { description: 'Slab looks cracked', visibility: 'contractor' });
  observationId = observation.body.data.id;
});
afterAll(() => overrideStorage(null));

const files = () => `/projects/${fx.projectId}/attachments`;
const file = (over: Record<string, unknown> = {}) => ({ entityType: 'instruction', entityId: evidenceTargetId, filename: 'evidence.jpg', mimeType: 'image/jpeg', sizeBytes: 2000, ...over });
const storageKeyOf = async (id: string) => (await db.select({ key: attachments.storageKey }).from(attachments).where(eq(attachments.id, id)))[0]!.key;

describe('video evidence', () => {
  it('is accepted up to its own, larger limit and confirmed like any other file', async () => {
    const registered = await fx.post('contractor', files(), file({ filename: 'repair.mp4', mimeType: 'video/mp4', sizeBytes: 60 * MB }));
    expect(registered.status).toBe(201);
    const id = registered.body.data.attachment.id as string;
    storage.simulateUpload(await storageKeyOf(id), 60 * MB);
    const confirmed = await fx.post('contractor', `${files()}/${id}/confirm`);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.status).toBe('uploaded');
  });

  it('accepts the phone formats: MP4, MOV and WebM', async () => {
    for (const mimeType of ['video/mp4', 'video/quicktime', 'video/webm']) {
      expect((await fx.post('contractor', files(), file({ filename: 'clip', mimeType, sizeBytes: 5 * MB }))).status, mimeType).toBe(201);
    }
  });

  it('is refused above 100 MB, while other files keep their 25 MB limit', async () => {
    const bigVideo = await fx.post('contractor', files(), file({ mimeType: 'video/mp4', sizeBytes: 101 * MB }));
    expect(bigVideo.status).toBe(400);
    expect(JSON.stringify(bigVideo.body)).toMatch(/Videos can be at most 100 MB/);
    const bigPhoto = await fx.post('contractor', files(), file({ sizeBytes: 26 * MB }));
    expect(bigPhoto.status).toBe(400);
    expect(JSON.stringify(bigPhoto.body)).toMatch(/at most 25 MB/);
  });

  it('is refused for formats we do not accept', async () => {
    expect((await fx.post('contractor', files(), file({ mimeType: 'video/x-msvideo', sizeBytes: 5 * MB }))).status).toBe(400);
  });

  it('is rejected at confirmation if more was uploaded than the limit allows', async () => {
    const registered = await fx.post('contractor', files(), file({ mimeType: 'video/mp4', sizeBytes: 90 * MB }));
    const id = registered.body.data.attachment.id as string;
    const key = await storageKeyOf(id);
    storage.simulateUpload(key, 120 * MB);
    const confirmed = await fx.post('contractor', `${files()}/${id}/confirm`);
    expect(confirmed.status).toBeGreaterThanOrEqual(400);
    expect(storage.has(key)).toBe(false);
  });
});

describe('a photo of a page of the Site Instruction Manual', () => {
  let simId: string;

  it('can be attached to an instruction, with its page number', async () => {
    const registered = await fx.post('consultant', files(), file({ entityType: 'instruction', entityId: instructionId, filename: 'sim-page-12.jpg', kind: 'sim_page', simPageNumber: 12 }));
    expect(registered.status).toBe(201);
    expect(registered.body.data.attachment.kind).toBe('sim_page');
    expect(registered.body.data.attachment.simPageNumber).toBe(12);
    simId = registered.body.data.attachment.id;
    storage.simulateUpload(await storageKeyOf(simId), 2000);
    expect((await fx.post('consultant', `${files()}/${simId}/confirm`)).status).toBe(200);
  });

  it('can be listed on its own, apart from ordinary evidence', async () => {
    const ordinary = await fx.post('consultant', files(), file({ entityType: 'instruction', entityId: instructionId, filename: 'site-photo.jpg' }));
    const ordinaryId = ordinary.body.data.attachment.id as string;
    storage.simulateUpload(await storageKeyOf(ordinaryId), 2000);
    await fx.post('consultant', `${files()}/${ordinaryId}/confirm`);

    const query = `entityType=instruction&entityId=${instructionId}`;
    const simOnly = await fx.get('consultant', `${files()}?${query}&kind=sim_page`);
    expect((simOnly.body.data as { id: string }[]).map((a) => a.id)).toEqual([simId]);
    const evidenceOnly = await fx.get('consultant', `${files()}?${query}&kind=evidence`);
    expect((evidenceOnly.body.data as { id: string }[]).map((a) => a.id)).toEqual([ordinaryId]);
    const everything = await fx.get('consultant', `${files()}?${query}`);
    expect(everything.body.data).toHaveLength(2);
  });

  it('can also go on an observation or an instruction, and be filed by the PM and the clerk of works', async () => {
    expect((await fx.post('pm', files(), file({ entityType: 'observation', entityId: observationId, kind: 'sim_page' }))).status).toBe(201);
    expect((await fx.post('cow', files(), file({ entityType: 'instruction', entityId: instructionId, kind: 'sim_page', simPageNumber: 3 }))).status).toBe(201);
  });

  it('is for the people who file the manual, not the contractor or the client', async () => {
    expect((await fx.post('contractor', files(), file({ entityType: 'instruction', entityId: instructionId, kind: 'sim_page' }))).status).toBe(403);
    expect([403, 404]).toContain((await fx.post('client', files(), file({ entityType: 'instruction', entityId: instructionId, kind: 'sim_page' }))).status);
  });

  it('must be a photo or a PDF, on a site record, with a sensible page number', async () => {
    const base = { entityType: 'instruction', entityId: instructionId, kind: 'sim_page' };
    expect((await fx.post('consultant', files(), file({ ...base, mimeType: 'video/mp4' }))).status).toBe(400);
    expect((await fx.post('consultant', files(), file({ ...base, mimeType: 'text/plain' }))).status).toBe(400);
    expect((await fx.post('consultant', files(), file({ ...base, entityType: 'document_revision' }))).status).toBe(400);
    expect((await fx.post('consultant', files(), file({ ...base, simPageNumber: 0 }))).status).toBe(400);
    expect((await fx.post('consultant', files(), file({ ...base, mimeType: 'application/pdf' }))).status).toBe(201);
  });

  it('takes a page number only when it is a SIM page', async () => {
    expect((await fx.post('consultant', files(), file({ simPageNumber: 4 }))).status).toBe(400);
  });

  it('is guarded by the database too', async () => {
    await expect(
      db.insert(attachments).values({ projectId: fx.projectId, entityType: 'instruction', entityId: instructionId, storageKey: 'k', originalFilename: 'x', mimeType: 'image/jpeg', sizeBytes: 1, kind: 'evidence', simPageNumber: 5, uploadedBy: fx.ids['consultant']! }),
    ).rejects.toThrow();
  });

  it('follows the record\'s visibility: a contractor can open the page attached to an instruction they may see', async () => {
    const download = await fx.get('contractor', `${files()}/${simId}/download`);
    expect(download.status).toBe(200);
    expect(download.body.data.url).toContain('https://storage.test/download/');
  });
});
