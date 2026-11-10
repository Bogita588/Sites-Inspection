import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
beforeAll(async () => {
  f = await buildFixture();
});

describe('disciplines', () => {
  it('lists the seeded disciplines for any signed-in user, including contractors', async () => {
    for (const who of ['consultant', 'contractor', 'client']) {
      const response = await f.get(who, '/disciplines');
      expect(response.status, who).toBe(200);
      expect(response.body.data).toHaveLength(7);
      expect(response.body.data[0]).toEqual({ id: expect.any(String), key: expect.any(String), name: expect.any(String) });
    }
    const keys = (await f.get('consultant', '/disciplines')).body.data.map((d: { key: string }) => d.key);
    expect(keys).toEqual(expect.arrayContaining(['architecture', 'civil_structural', 'services_engineering']));
  });

  it('requires authentication', async () => {
    expect((await request(f.app).get('/api/v1/disciplines')).status).toBe(401);
  });
});
