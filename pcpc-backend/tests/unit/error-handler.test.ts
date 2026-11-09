import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { requestIdMiddleware } from '../../src/middleware/request-id.js';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { AppError } from '../../src/shared/errors/app-error.js';

function errorApp(error: unknown) {
  const app = express();
  app.use(requestIdMiddleware);
  app.get('/', (_req, _res, next) => next(error));
  app.use(errorHandler);
  return app;
}

describe('error handler mapping', () => {
  it('maps AppError status and details', async () => {
    const response = await request(errorApp(new AppError('CONFLICT', 'Conflict', 409, [{ field: 'x' }])))
      .get('/')
      .expect(409);
    expect(response.body.error.code).toBe('CONFLICT');
    expect(response.body.error.details).toHaveLength(1);
  });
  it('does not expose unknown error details or stack', async () => {
    const response = await request(errorApp(new Error('secret SQL detail'))).get('/').expect(500);
    expect(response.body.error.message).toBe('An unexpected error occurred');
    expect(JSON.stringify(response.body)).not.toContain('secret SQL detail');
    expect(JSON.stringify(response.body)).not.toContain('stack');
  });
});
