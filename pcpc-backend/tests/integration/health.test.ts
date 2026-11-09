import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import type { HealthRepository } from '../../src/features/health/types.js';

const repository: HealthRepository = { checkDatabase: vi.fn().mockResolvedValue(true) };
const app = createApp({ healthRepository: repository });

describe('health API', () => {
  it('returns liveness in the success envelope without calling the database', async () => {
    const response = await request(app).get('/api/v1/health').expect(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe('ok');
    expect(response.body.data.timestamp).toBeTruthy();
    expect(repository.checkDatabase).not.toHaveBeenCalled();
  });
  it('returns readiness when repository is healthy', async () => {
    const response = await request(app).get('/api/v1/health/ready').expect(200);
    expect(response.body.data.status).toBe('ready');
  });
  it('returns a 503 envelope when database is unavailable', async () => {
    const unavailable = createApp({ healthRepository: { checkDatabase: vi.fn().mockRejectedValue(new Error('database down')) } });
    const response = await request(unavailable).get('/api/v1/health/ready').expect(503);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });
  it('returns a 404 envelope for an unknown route', async () => {
    const response = await request(app).get('/api/v1/does-not-exist').expect(404);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(response.body.requestId).toBeTruthy();
  });
  it('echoes a valid request ID', async () => {
    const id = '123e4567-e89b-42d3-a456-426614174000';
    const response = await request(app).get('/api/v1/health').set('x-request-id', id).expect(200);
    expect(response.headers['x-request-id']).toBe(id);
  });
});
