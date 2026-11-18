import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { PROCESSABLE_IMAGE_TYPES } from '../../src/features/attachments/attachments.constants.js';
import { processAttachmentImage, variantKey } from '../../src/features/attachments/attachments.images.js';
import { findAttachment, listUnprocessedImages } from '../../src/features/attachments/attachments.repository.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';

let fx: Fixture;
let storage: FakeStorage;
let instructionId: string;
let draftId: string;

const files = () => `/projects/${fx.projectId}/attachments`;
const keyOf = async (id: string) => (await db.select({ key: attachments.storageKey }).from(attachments).where(eq(attachments.id, id)))[0]!.key;

beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  fx = await buildFixture();
  const created = await fx.post('consultant', `/projects/${fx.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Photos', body: 'Photos of the work' });
  instructionId = created.body.data.id;
  await fx.post('consultant', `/projects/${fx.projectId}/instructions/${instructionId}/transitions`, { to: 'issued' });
  // A draft: written by the consultant, not yet shown to the contractor.
  const draft = await fx.post('consultant', `/projects/${fx.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Draft', body: 'Not yet issued' });
  draftId = draft.body.data.id;
});
afterAll(() => overrideStorage(null));

const jpeg = (width: number, height: number, orientation?: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 200, g: 120, b: 40 } } })
    .jpeg()
    .withMetadata(orientation ? { orientation } : {})
    .toBuffer();

async function upload(who: string, entityId: string, body: Buffer, mimeType = 'image/jpeg', filename = 'IMG_0001.jpg'): Promise<string> {
  const registered = await fx.post(who, files(), { entityType: 'instruction', entityId, filename, mimeType, sizeBytes: body.length });
  expect(registered.status).toBe(201);
  const id = registered.body.data.attachment.id as string;
  storage.simulateUpload(await keyOf(id), body.length, body);
  const confirmed = await fx.post(who, `${files()}/${id}/confirm`);
  expect(confirmed.status).toBe(200);
  return id;
}
const listed = async (who: string, entityId = instructionId) => (await fx.get(who, `${files()}?entityType=instruction&entityId=${entityId}`)).body.data as Record<string, unknown>[];

describe('the smaller sizes of a photo', () => {
  it('are made when the upload is confirmed: thumbnail and medium exist, and the record has its size and a placeholder', async () => {
    const id = await upload('contractor', instructionId, await jpeg(2000, 1500));
    const key = await keyOf(id);
    const thumb = await sharp(storage.bytes(variantKey(key, 'thumb'))!).metadata();
    const medium = await sharp(storage.bytes(variantKey(key, 'medium'))!).metadata();
    expect([thumb.format, thumb.width]).toEqual(['webp', 320]);
    expect([medium.format, medium.width]).toEqual(['webp', 1000]);

    const [file] = (await listed('contractor')).filter((entry) => entry['id'] === id);
    expect(file).toMatchObject({ width: 2000, height: 1500 });
    expect(typeof file?.['placeholder']).toBe('string');
    expect((file?.['placeholder'] as string).length).toBeLessThan(60);
    expect(file?.['thumbUrl']).toContain(variantKey(key, 'thumb'));
    expect(file?.['mediumUrl']).toContain(variantKey(key, 'medium'));
    expect(file?.['largeUrl']).toContain(key);
    expect(file).not.toHaveProperty('storageKey');
  });

  it('are listed under the same links for the whole of a window, so the browser can keep the photo', async () => {
    const id = await upload('contractor', instructionId, await jpeg(800, 600));
    const pick = async () => (await listed('contractor')).find((entry) => entry['id'] === id)?.['thumbUrl'];
    expect(await pick()).toBe(await pick());
  });

  it('report the photo as a person sees it: a phone held upright (rotated by the camera) is taller than wide', async () => {
    const id = await upload('contractor', instructionId, await jpeg(1200, 800, 6));
    const [row] = await db.select().from(attachments).where(eq(attachments.id, id));
    expect([row?.width, row?.height]).toEqual([800, 1200]);
  });

  it('do not carry what the camera wrote into the file (where the photo was taken)', async () => {
    const withExif = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#888' } }).jpeg().withExif({ IFD0: { Copyright: 'secret place' } }).toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();
    const id = await upload('contractor', instructionId, withExif);
    const key = await keyOf(id);
    for (const size of ['thumb', 'medium'] as const) expect((await sharp(storage.bytes(variantKey(key, size))!).metadata()).exif).toBeUndefined();
  });

  it('are not made for a PDF, and a photo that cannot be read still uploads, at full size', async () => {
    const pdf = await upload('contractor', instructionId, Buffer.from('%PDF-1.4 fake'), 'application/pdf', 'scope.pdf');
    const broken = await upload('contractor', instructionId, Buffer.from('this is not a picture at all'));
    const all = await listed('contractor');
    for (const id of [pdf, broken]) {
      const entry = all.find((file) => file['id'] === id);
      expect(entry).toBeDefined();
      expect(entry).not.toHaveProperty('thumbUrl');
      expect(entry?.['processedAt']).toBeNull();
    }
  });

  it('can be made later for photos uploaded before they existed (the backfill), and only once', async () => {
    const id = await upload('contractor', instructionId, await jpeg(1600, 1200));
    // Pretend it was uploaded before the feature: no sizes recorded.
    await db.update(attachments).set({ width: null, height: null, placeholder: null, processedAt: null }).where(eq(attachments.id, id));
    const pending = await listUnprocessedImages(null, 100, PROCESSABLE_IMAGE_TYPES);
    expect(pending.map((row) => row.id)).toContain(id);

    const done = await processAttachmentImage((await findAttachment(fx.projectId, id))!);
    expect(done.processedAt).not.toBeNull();
    expect([done.width, done.height]).toEqual([1600, 1200]);
    expect((await listUnprocessedImages(null, 100, PROCESSABLE_IMAGE_TYPES)).map((row) => row.id)).not.toContain(id);
    // A second run changes nothing.
    const again = await processAttachmentImage(done);
    expect(again.processedAt?.getTime()).toBe(done.processedAt?.getTime());
  });
});

describe('downloading a file through the API', () => {
  it('sends the bytes as a download named after the project and the record, not after the phone', async () => {
    const original = await jpeg(640, 480);
    const id = await upload('contractor', instructionId, original, 'image/jpeg', 'IMG_20261117_093000.jpg');
    const response = await fx.get('contractor', `${files()}/${id}/file`);
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('image/jpeg');
    expect(response.headers['content-disposition']).toMatch(/^attachment; filename="PRJ-[\w-]+_instruction_photo-\d+\.jpg"/);
    expect(response.headers['content-disposition']).not.toContain('IMG_2026');
    expect(Buffer.isBuffer(response.body)).toBe(true);
    expect((response.body as Buffer).equals(original)).toBe(true);
    expect(response.headers['cache-control']).toContain('no-store');
  });

  it('keeps the name of a document', async () => {
    const id = await upload('contractor', instructionId, Buffer.from('%PDF-1.4 fake'), 'application/pdf', 'Bill of quantities.pdf');
    const response = await fx.get('contractor', `${files()}/${id}/file`);
    expect(response.headers['content-disposition']).toContain('Bill of quantities.pdf');
  });

  it('is refused to someone who may not see the record, exactly as the link is, and for a file that does not exist', async () => {
    const id = await upload('consultant', draftId, await jpeg(300, 200));
    expect((await fx.get('contractor', `${files()}/${id}/file`)).status).toBe(404);
    expect((await fx.get('contractor', `${files()}/${id}/download`)).status).toBe(404);
    expect((await fx.get('consultant', `${files()}/${id}/file`)).status).toBe(200);
    expect((await fx.get('consultant', `${files()}/00000000-0000-4000-8000-000000000000/file`)).status).toBe(404);
  });
});
