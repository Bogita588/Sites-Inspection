import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { attachments } from '../../src/database/schema/attachments.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage, type FakeStorage } from '../setup/fake-storage.js';
import { eq } from 'drizzle-orm';

let f: Fixture;
let storage: FakeStorage;
let defectId = '';
let instructionId = '';

const defects = () => `/projects/${f.projectId}/defects`;
const move = (who: string, id: string, body: object) => f.post(who, `${defects()}/${id}/transitions`, body);

beforeAll(async () => {
  storage = createFakeStorage();
  overrideStorage(storage);
  f = await buildFixture();
  return () => overrideStorage(null);
});

describe('defects', () => {
  it('creates a numbered defect that is open and visible to the contractor', async () => {
    const created = await f.post('consultant', defects(), { title: 'Honeycombing on column C4', description: 'Visible voids at the base of the column.', severity: 'high', dueDate: '2020-01-01' });
    expect(created.status).toBe(201);
    expect(created.body.data.reference).toBe('DEF-0001');
    expect(created.body.data.status).toBe('open');
    expect(created.body.data.isOverdue).toBe(true);
    expect(created.body.data).not.toHaveProperty('deletedAt');
    defectId = created.body.data.id as string;
    expect((await f.get('contractor', defects())).body.data).toHaveLength(1);
  });

  it('lets a contractor raise a self-identified defect, and keeps client out of contractor-visible ones', async () => {
    const created = await f.post('contractor', defects(), { title: 'Wrong rebar delivered', description: 'Delivered 12mm instead of 16mm.' });
    expect(created.status).toBe(201);
    expect(created.body.data.reference).toBe('DEF-0002');
    expect((await f.get('client', defects())).body.data).toHaveLength(0);
    expect((await f.get('client', `${defects()}/${defectId}`)).status).toBe(404);
  });

  it('hides internal defects from the contractor', async () => {
    const internal = await f.post('consultant', defects(), { title: 'Design clash at gridline 4', description: 'Beam and duct conflict. Not yet shared.', visibility: 'internal' });
    expect(internal.status).toBe(201);
    expect((await f.get('contractor', `${defects()}/${internal.body.data.id}`)).status).toBe(404);
    expect((await f.get('contractor', defects())).body.data).toHaveLength(2);
  });

  it('assigns only with an organisation, and only by someone allowed to assign', async () => {
    expect((await move('contractor', defectId, { to: 'assigned', assignedProjectOrganisationId: f.ids['contractorOrg'] })).status).toBe(403);
    expect((await move('consultant', defectId, { to: 'assigned' })).status).toBe(400);
    expect((await move('consultant', defectId, { to: 'assigned', assignedProjectOrganisationId: f.ids['contractorOrg'], assignedToUserId: f.ids['ict'] })).status).toBe(400);
    const assigned = await move('consultant', defectId, { to: 'assigned', assignedProjectOrganisationId: f.ids['contractorOrg'], assignedToUserId: f.ids['contractor'], comment: 'Contractor to break out and repair' });
    expect(assigned.status).toBe(200);
    expect(assigned.body.data.status).toBe('assigned');
    expect(assigned.body.data.assignedToUserId).toBe(f.ids['contractor']);
  });

  it('refuses shortcuts: nothing closes without going through verification', async () => {
    expect((await move('consultant', defectId, { to: 'closed' })).status).toBe(409);
    expect((await move('contractor', defectId, { to: 'in_progress' })).status).toBe(200);
    expect((await move('contractor', defectId, { to: 'closed' })).status).toBe(409);
  });

  it('keeps defects and instructions separate: linking changes neither record', async () => {
    const draft = await f.post('consultant', `/projects/${f.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Repair honeycombing', body: 'Break out, clean and patch with approved grout.' });
    instructionId = draft.body.data.id as string;
    const link = await f.post('consultant', `${defects()}/${defectId}/instruction-links`, { instructionId });
    expect(link.status).toBe(201);
    expect((await f.post('consultant', `${defects()}/${defectId}/instruction-links`, { instructionId })).status).toBe(409);
    expect((await f.post('contractor', `${defects()}/${defectId}/instruction-links`, { instructionId })).status).toBe(403);

    // The draft instruction is hidden from the contractor even through the link.
    expect((await f.get('contractor', `${defects()}/${defectId}`)).body.data.linkedInstructions).toHaveLength(0);
    expect((await f.get('consultant', `${defects()}/${defectId}`)).body.data.linkedInstructions).toHaveLength(1);

    await f.post('consultant', `/projects/${f.projectId}/instructions/${instructionId}/transitions`, { to: 'issued' });
    const seen = (await f.get('contractor', `${defects()}/${defectId}`)).body.data.linkedInstructions as { reference: string; status: string }[];
    expect(seen).toEqual([expect.objectContaining({ reference: 'INS-0001', status: 'issued' })]);
  });

  it('closes only through verification, reopens, and never touches the linked instruction', async () => {
    expect((await move('contractor', defectId, { to: 'submitted_for_verification', comment: 'Repaired, photos attached' })).status).toBe(200);
    expect((await move('contractor', defectId, { to: 'closed' })).status).toBe(403);
    expect((await move('consultant', defectId, { to: 'in_progress', comment: 'Patch is proud of the face' })).status).toBe(200);
    expect((await move('contractor', defectId, { to: 'submitted_for_verification' })).status).toBe(200);
    const closed = await move('consultant', defectId, { to: 'closed', comment: 'Verified on site' });
    expect(closed.status).toBe(200);
    expect(closed.body.data.isOverdue).toBe(false);

    const instruction = await f.get('consultant', `/projects/${f.projectId}/instructions/${instructionId}`);
    expect(instruction.body.data.status).toBe('issued');

    expect((await move('consultant', defectId, { to: 'reopened', comment: 'Crack reappeared' })).status).toBe(200);
    expect((await move('contractor', defectId, { to: 'in_progress' })).status).toBe(200);
  });

  it('keeps the whole history', async () => {
    const history = await f.get('contractor', `${defects()}/${defectId}/history`);
    expect(history.status).toBe(200);
    expect((history.body.data as { action: string }[]).map((entry) => entry.action)).toEqual([
      'defect.created',
      'defect.assigned',
      'defect.in_progress',
      'defect.instruction_linked',
      'defect.submitted_for_verification',
      'defect.in_progress',
      'defect.submitted_for_verification',
      'defect.closed',
      'defect.reopened',
      'defect.in_progress',
    ]);
  });
});

describe('evidence uploads', () => {
  let attachmentId = '';
  let storageKey = '';
  const files = () => `/projects/${f.projectId}/attachments`;
  const photo = (over: object = {}) => ({ entityType: 'defect', entityId: defectId, filename: 'column-c4.jpg', mimeType: 'image/jpeg', sizeBytes: 2048, ...over });

  it('registers a file, returns an upload URL and never reveals the storage path', async () => {
    const response = await f.post('contractor', files(), photo({ clientId: 'device-photo-0001' }));
    expect(response.status).toBe(201);
    expect(response.body.data.attachment.status).toBe('pending');
    expect(response.body.data.upload).toMatchObject({ method: 'PUT', headers: { 'content-type': 'image/jpeg' } });
    expect(response.body.data.upload.url).toContain('https://storage.test/upload/');
    expect(JSON.stringify(response.body.data.attachment)).not.toMatch(/storageKey|deletedAt/);
    attachmentId = response.body.data.attachment.id as string;
    const [row] = await db.select().from(attachments).where(eq(attachments.id, attachmentId));
    storageKey = row!.storageKey;
    expect(storageKey).not.toContain('column-c4');
  });

  it('is safe to retry: the same clientId returns the same record', async () => {
    const again = await f.post('contractor', files(), photo({ clientId: 'device-photo-0001' }));
    expect(again.status).toBe(200);
    expect(again.body.data.attachment.id).toBe(attachmentId);
  });

  it('rejects disallowed types, oversized files, unknown records and users who cannot upload', async () => {
    expect((await f.post('contractor', files(), photo({ mimeType: 'application/x-msdownload', filename: 'x.exe' }))).status).toBe(400);
    expect((await f.post('contractor', files(), photo({ sizeBytes: 999_999_999 }))).status).toBe(400);
    expect((await f.post('contractor', files(), photo({ filename: '../etc/passwd' }))).status).toBe(400);
    expect((await f.post('contractor', files(), photo({ entityId: '01a1bf74-25e8-7413-be40-0a6f844f049d' }))).status).toBe(404);
    expect((await f.post('client', files(), photo())).status).toBe(403);
  });

  it('will not confirm a file that has not arrived, or that is not the size declared', async () => {
    const path = `${files()}/${attachmentId}/confirm`;
    expect((await f.post('contractor', path)).status).toBe(409);

    storage.simulateUpload(storageKey, 9999);
    expect((await f.post('contractor', path)).status).toBe(409);
    expect(storage.has(storageKey)).toBe(false);
    const [row] = await db.select().from(attachments).where(eq(attachments.id, attachmentId));
    expect(row!.status).toBe('rejected');
  });

  it('confirms a matching upload, only for the uploader, and is idempotent', async () => {
    const registered = await f.post('contractor', files(), photo({ filename: 'repair.jpg' }));
    const id = registered.body.data.attachment.id as string;
    const [row] = await db.select().from(attachments).where(eq(attachments.id, id));
    storage.simulateUpload(row!.storageKey, 2048);

    expect((await f.post('consultant', `${files()}/${id}/confirm`)).status).toBe(403);
    const done = await f.post('contractor', `${files()}/${id}/confirm`);
    expect(done.status).toBe(200);
    expect(done.body.data.status).toBe('uploaded');
    expect((await f.post('contractor', `${files()}/${id}/confirm`)).status).toBe(200);
    attachmentId = id;
  });

  it('lists and downloads for people who can see the record, and hides it from everyone else', async () => {
    const list = await f.get('consultant', `${files()}?entityType=defect&entityId=${defectId}`);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].originalFilename).toBe('repair.jpg');

    const download = await f.get('consultant', `${files()}/${attachmentId}/download`);
    expect(download.status).toBe(200);
    expect(download.body.data.url).toContain('https://storage.test/download/');
    expect(download.body.data.filename).toBe('repair.jpg');

    expect((await f.get('client', `${files()}?entityType=defect&entityId=${defectId}`)).status).toBe(404);
    expect((await f.get('client', `${files()}/${attachmentId}/download`)).status).toBe(404);
  });

  it('follows the parent record: a draft stays private to those who write it', async () => {
    const draftId = (await f.post('consultant', `/projects/${f.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Draft only', body: 'Not issued yet.' })).body.data.id as string;
    const mine = await f.post('consultant', files(), photo({ entityType: 'instruction', entityId: draftId, filename: 'markup.pdf', mimeType: 'application/pdf' }));
    expect(mine.status).toBe(201);
    expect((await f.post('contractor', files(), photo({ entityType: 'instruction', entityId: draftId }))).status).toBe(404);
    expect((await f.get('contractor', `${files()}?entityType=instruction&entityId=${draftId}`)).status).toBe(404);

    // An observation is read by every party, so the contractor sees it, but nobody writes on it except those who write observations.
    const note = (await f.post('consultant', `/projects/${f.projectId}/observations`, { description: 'A note everyone reads', visibility: 'internal' })).body.data;
    expect(note.visibility).toBe('all_parties');
    expect((await f.get('contractor', `${files()}?entityType=observation&entityId=${note.id}`)).status).toBe(200);
  });
});
