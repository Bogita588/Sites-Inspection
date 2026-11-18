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

const P = () => `/projects/${fx.projectId}`;
const addPhoto = (observationId: string) =>
  fx.post('consultant', `${P()}/attachments`, { entityType: 'observation', entityId: observationId, filename: 'photo.jpg', mimeType: 'image/jpeg', sizeBytes: 2000 });

describe('adding photos to an observation', () => {
  it('works while the inspection is open and is refused once it is closed', async () => {
    const visit = (await fx.post('consultant', `${P()}/site-visits`, { purpose: 'Photos after the visit' })).body.data.id as string;
    const observation = (await fx.post('consultant', `${P()}/observations`, { description: 'Honeycombing at column C4', siteVisitId: visit })).body.data.id as string;
    expect((await addPhoto(observation)).status).toBe(201);
    expect((await fx.post('pm', `${P()}/site-visits/${visit}/close`, { attendedUserIds: [fx.ids['consultant']] })).status).toBe(200);
    const refused = await addPhoto(observation);
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toMatch(/inspection is closed/i);
  });

  it('still works for an observation that is on no inspection', async () => {
    const observation = (await fx.post('consultant', `${P()}/observations`, { description: 'Standalone note about the fence' })).body.data.id as string;
    expect((await addPhoto(observation)).status).toBe(201);
  });
});
