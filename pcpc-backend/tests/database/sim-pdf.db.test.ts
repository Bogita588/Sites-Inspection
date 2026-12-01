import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { buildPrintPage } from '../../src/features/sim/sim.service.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';

vi.hoisted(() => {
  process.env['RATE_LIMIT_MAX'] = '100000';
});

let fx: Fixture;
let storage: FakeStorage;
const P = () => `/projects/${fx.projectId}`;
const sim = (visitId: string) => `${P()}/sim/${visitId}`;
const actor = (key: string) => ({ userId: fx.ids[key]!, organisationId: '', email: '', fullName: key });
const jpeg = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: { r: 90, g: 120, b: 200 } } }).jpeg().toBuffer();
const keyOf = async (id: string) => (await db.select({ key: attachments.storageKey }).from(attachments).where(eq(attachments.id, id)))[0]!.key;

async function open(): Promise<string> {
  const response = await fx.post('pm', `${P()}/site-visits`, { purpose: 'Pre-pour inspection of the Level 3 slab', visitType: 'routine' });
  expect(response.status).toBe(201);
  return response.body.data.id as string;
}
async function attach(who: string, body: { entityType: string; entityId: string; filename?: string; mimeType?: string; caption?: string; kind?: string; simPageNumber?: number }, bytes: Buffer): Promise<string> {
  const registered = await fx.post(who, `${P()}/attachments`, { filename: 'photo.jpg', mimeType: 'image/jpeg', ...body, sizeBytes: bytes.length });
  expect(registered.status, 'register').toBe(201);
  const id = registered.body.data.attachment.id as string;
  storage.simulateUpload(await keyOf(id), bytes.length, bytes);
  expect((await fx.post(who, `${P()}/attachments/${id}/confirm`)).status, 'confirm').toBe(200);
  return id;
}

let visit: string;
let instructionId: string;
let internalObservationId: string;

beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  fx = await buildFixture();
  visit = await open();
  const saved = await fx.post('consultant', `${sim(visit)}/entries`, {
    observations: [
      { description: 'Honeycombing at the base of column C4', locationText: 'Block A', visibility: 'all_parties' },
      { description: 'Internal note: the contractor is behind', visibility: 'internal' },
    ],
    instructions: [{ title: 'Repair column C4', body: 'Break out and repair the honeycombed concrete', instructionType: 'defect_rectification', dueDate: '2026-12-01', issueNow: true, visibility: 'all_parties' }],
  });
  expect(saved.status).toBe(201);
  instructionId = saved.body.data.created.instructions[0].id;
  internalObservationId = saved.body.data.created.observations[1].id;
  // Its life: amended, acknowledged, a question and its answer.
  const instruction = (await fx.get('consultant', `${P()}/instructions/${instructionId}`)).body.data;
  expect((await fx.post('consultant', `${P()}/instructions/${instructionId}/amendments`, { expectedVersion: instruction.version, reason: 'Matches the pour programme', dueDate: '2026-12-05' })).status).toBe(200);
  expect((await fx.post('contractor', `${P()}/instructions/${instructionId}/transitions`, { to: 'acknowledged' })).status).toBe(200);
  expect((await fx.post('contractor', `${P()}/instructions/${instructionId}/responses`, { kind: 'clarification_request', body: 'Which mortar is approved?' })).status).toBe(201);
  expect((await fx.post('consultant', `${P()}/instructions/${instructionId}/responses`, { kind: 'clarification_reply', body: 'Use the approved repair mortar.' })).status).toBe(201);
  await attach('consultant', { entityType: 'instruction', entityId: instructionId, caption: 'Column after repair' }, await jpeg(1600, 900));
});
afterAll(() => overrideStorage(null));

describe('the page of the Site Instruction Manual as a PDF', () => {
  it('is a PDF file the project manager can download, named for the project and the inspection', async () => {
    const response = await fx.get('pm', `${sim(visit)}/pdf`).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/pdf/);
    expect(response.headers['content-disposition']).toMatch(/attachment; filename="[^"]+-SIM\.pdf"/);
    expect(response.headers['cache-control']).toMatch(/no-store/);
    expect((response.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('is closed to people who are not on the project', async () => {
    expect((await fx.get('ict', `${sim(visit)}/pdf`)).status).toBe(403);
  });

  it('carries each instruction\'s history with the names, the reason and what an amendment changed, oldest first', async () => {
    const page = await buildPrintPage(actor('pm'), fx.projectId, visit);
    const [instruction] = page.instructions;
    expect(instruction!.history.map((event) => event.label)).toEqual(['Drafted', 'Issued to the contractor', 'Amended', 'Acknowledged by the contractor', 'Clarification asked', 'Clarification answered']);
    const amended = instruction!.history.find((event) => event.label === 'Amended')!;
    expect(amended.note).toBe('Matches the pour programme');
    expect(amended.changes).toEqual([{ field: 'Required completion date', before: '1 December 2026', after: '5 December 2026' }]);
    expect(amended.who).toBe('consultant');
    expect(instruction!.history.find((event) => event.label === 'Clarification asked')!.note).toBe('Which mortar is approved?');
    expect(instruction!.status).toBe('Acknowledged');
    expect(instruction!.meta).toMatch(/Defect rectification/);
    expect(instruction!.meta).toMatch(/Amended 1 time/);
  });

  it('names, on separate lines and by real name, who wrote and who issued each instruction', async () => {
    const page = await buildPrintPage(actor('pm'), fx.projectId, visit);
    const [instruction] = page.instructions;
    expect(instruction!.people.map((person) => person.label)).toEqual(['Written by', 'Issued by']);
    expect(instruction!.people.every((person) => person.name === 'consultant' && person.detail.length > 0)).toBe(true);
    // The names are kept out of the facts line, so each one prints on a line of its own.
    expect(instruction!.meta).not.toMatch(/Written by|Issued by/);
  });

  it('shows the photos with their captions, upright and as a JPEG that fits the page', async () => {
    const page = await buildPrintPage(actor('pm'), fx.projectId, visit);
    const [photo] = page.instructions[0]!.photos;
    expect(photo!.caption).toBe('Column after repair');
    expect(photo!.image.data.subarray(0, 2).toString('hex')).toBe('ffd8');
    // It prints from the stored medium size (1000 pixels wide) and keeps the shape of the photo.
    expect(photo!.image.width).toBe(1000);
    expect(photo!.image.height).toBe(563);
    expect(page.instructions[0]!.missingPhotos).toBe(0);
  });

  it('says how many photos could not be printed instead of failing, and leaves a PDF out of the photos', async () => {
    await attach('consultant', { entityType: 'instruction', entityId: instructionId, filename: 'IMG.png', mimeType: 'image/png' }, Buffer.from('not really a picture'));
    const page = await buildPrintPage(actor('pm'), fx.projectId, visit);
    expect(page.instructions[0]!.photos).toHaveLength(1);
    expect(page.instructions[0]!.missingPhotos).toBe(1);
  });

  it('gives each person what the screen shows them, and the contractor none of PLENG\'s drafting in the history', async () => {
    for (const who of ['contractor', 'client', 'cow', 'pm']) {
      const onScreen = (await fx.get(who, sim(visit))).body.data.entries;
      const printed = await buildPrintPage(actor(who), fx.projectId, visit);
      expect(printed.observations.map((entry) => entry.reference), who).toEqual(onScreen.observations.map((entry: { reference: string }) => entry.reference));
      expect(printed.instructions.map((entry) => entry.reference), who).toEqual(onScreen.instructions.map((entry: { reference: string }) => entry.reference));
    }
    const labels = (await buildPrintPage(actor('contractor'), fx.projectId, visit)).instructions[0]!.history.map((event) => event.label);
    expect(labels).not.toContain('Drafted');
    expect(labels).toContain('Issued to the contractor');
    expect(internalObservationId).toBeTruthy();
  });

  it('puts the scanned pages of the paper manual last, in page order, and leaves them out when asked', async () => {
    await attach('consultant', { entityType: 'site_visit', entityId: visit, kind: 'sim_page', simPageNumber: 2 }, await jpeg(800, 1100));
    await attach('consultant', { entityType: 'site_visit', entityId: visit, kind: 'sim_page', simPageNumber: 1 }, await jpeg(800, 1100));
    const withScans = await buildPrintPage(actor('pm'), fx.projectId, visit);
    expect(withScans.scans.map((scan) => scan.label)).toEqual(['page 1', 'page 2']);
    expect(withScans.scans.every((scan) => scan.photo !== null)).toBe(true);
    expect(withScans.inspectionPhotos).toHaveLength(0);
    const without = await buildPrintPage(actor('pm'), fx.projectId, visit, { scans: false });
    expect(without.scans).toHaveLength(0);
  });
});

describe('the whole Site Instruction Book as a PDF', () => {
  const book = (who: string, query = '') =>
    fx.get(who, `${P()}/sim/book/pdf${query}`).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
  const pagesOf = (response: { body: unknown }): number => ((response.body as Buffer).toString('latin1').match(/\/Type \/Page(?!s)/g) ?? []).length;

  it('is one PDF with a cover, a contents page and every inspection, named for the project', async () => {
    const second = await open();
    expect((await fx.post('consultant', `${sim(second)}/entries`, { observations: [{ description: 'Formwork in place', visibility: 'all_parties' }] })).status).toBe(201);
    const response = await book('pm');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/pdf/);
    expect(response.headers['content-disposition']).toMatch(/filename="[^"]+-Site-Instruction-Book\.pdf"/);
    expect((response.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    // Cover + contents + the first inspection (its page, two scans) + the second inspection's page.
    expect(pagesOf(response)).toBeGreaterThanOrEqual(6);
  });

  it('leaves the paper manual\'s scans out when asked, which makes the book shorter', async () => {
    const withScans = pagesOf(await book('pm'));
    const without = pagesOf(await book('pm', '?scans=false'));
    expect(without).toBe(withScans - 2);
  });

  it('can be limited to a period, and says so plainly when nothing falls inside it', async () => {
    const empty = await fx.get('pm', `${P()}/sim/book/pdf?from=2001-01-01&to=2001-12-31`);
    expect(empty.status).toBe(400);
    expect(JSON.stringify(empty.body)).toMatch(/no inspections to print for these dates/i);
    expect((await fx.get('pm', `${P()}/sim/book/pdf?from=2026-12-31&to=2026-01-01`)).status).toBe(400);
    expect((await fx.get('pm', `${P()}/sim/book/pdf?from=yesterday`)).status).toBe(400);
  });

  it('is printed by the contractor and the client too, and is closed to people who are not on the project', async () => {
    for (const who of ['contractor', 'client', 'cow']) expect((await book(who)).status, who).toBe(200);
    expect((await fx.get('ict', `${P()}/sim/book/pdf`)).status).toBe(403);
  });
});
