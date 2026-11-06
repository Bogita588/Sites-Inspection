import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { requestIdMiddleware } from '../../src/middleware/request-id.js';
import { validateRequest } from '../../src/middleware/validate-request.js';
import { errorHandler } from '../../src/middleware/error-handler.js';

function validationApp() {
  const app = express(); app.use(express.json()); app.use(requestIdMiddleware);
  app.post('/validate', validateRequest({ body: z.object({ name: z.string().min(2) }) }), (req, res) => res.json({ success: true, data: req.body, meta: {} }));
  app.get('/throws', () => { throw new Error('private stack detail'); });
  app.use(errorHandler); return app;
}

describe('shared middleware integration', () => {
  it('returns 400 with field details for invalid input', async () => {
    const response = await request(validationApp()).post('/validate').send({ name: '' }).expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details[0].field).toBe('name');
  });
  it('maps unknown route errors to a generic 500 without stack details', async () => {
    const response = await request(validationApp()).get('/throws').expect(500);
    expect(response.body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('private stack detail');
    expect(JSON.stringify(response.body)).not.toContain('stack');
  });
});
