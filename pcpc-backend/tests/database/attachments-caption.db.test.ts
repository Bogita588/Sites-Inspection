import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';
import { createFakeStorage } from '../setup/fake-storage.js';

let fx: Fixture;
let instructionId: string;

beforeAll(async () => {
  overrideStorage(createFakeStorage());
  fx = await buildFixture();
  const created = await fx.post('consultant', `/projects/${fx.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Caption test', body: 'Photos can carry a caption' });
  instructionId = created.body.data.id;
});
afterAll(() => overrideStorage(null));

const register = (caption?: string) =>
  fx.post('consultant', `/projects/${fx.projectId}/attachments`, {
    entityType: 'instruction',
    entityId: instructionId,
    filename: 'photo.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 2000,
    ...(caption !== undefined ? { caption } : {}),
  });

describe('photo caption', () => {
  it('is kept when given, trimmed, and is optional', async () => {
    const withCaption = await register('  Honeycombing at column C4  ');
    expect(withCaption.status).toBe(201);
    expect(withCaption.body.data.attachment.caption).toBe('Honeycombing at column C4');
    const without = await register();
    expect(without.status).toBe(201);
    expect(without.body.data.attachment.caption).toBeNull();
  });

  it('is refused when empty or longer than 120 characters', async () => {
    expect((await register('   ')).status).toBe(400);
    expect((await register('x'.repeat(121))).status).toBe(400);
  });
});
