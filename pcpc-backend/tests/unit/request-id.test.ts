import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { requestIdMiddleware } from '../../src/middleware/request-id.js';

const app = express();
app.use(requestIdMiddleware);
app.get('/', (req, res) => res.json({ requestId: req.id }));

describe('request ID middleware', () => {
  it('echoes a valid UUID', async () => {
    const id = '123e4567-e89b-42d3-a456-426614174000';
    const response = await request(app).get('/').set('x-request-id', id).expect(200);
    expect(response.headers['x-request-id']).toBe(id);
    expect(response.body.requestId).toBe(id);
  });
  it('replaces an invalid request ID with a UUID', async () => {
    const response = await request(app).get('/').set('x-request-id', 'bad').expect(200);
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/i);
  });
});
