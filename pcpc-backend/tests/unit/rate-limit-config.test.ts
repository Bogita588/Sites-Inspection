import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createRateLimiter, generalLimit } from '../../src/middleware/rate-limit.js';

describe('generalLimit', () => {
  it('is 300 unless RATE_LIMIT_MAX says otherwise', () => {
    expect(generalLimit({})).toBe(300);
  });

  it('takes the value from RATE_LIMIT_MAX', () => {
    expect(generalLimit({ RATE_LIMIT_MAX: '20000' })).toBe(20000);
  });

  it('ignores values that make no sense and keeps the safe default', () => {
    for (const bad of ['', 'lots', '12.5', '9', '-5', '0', '1000001', 'Infinity']) {
      expect(generalLimit({ RATE_LIMIT_MAX: bad }), bad).toBe(300);
    }
  });
});

describe('createRateLimiter', () => {
  const original = process.env['RATE_LIMIT_MAX'];
  afterEach(() => {
    if (original === undefined) delete process.env['RATE_LIMIT_MAX'];
    else process.env['RATE_LIMIT_MAX'] = original;
  });

  const appWith = (limiter: ReturnType<typeof createRateLimiter>) => {
    const app = express();
    app.use(limiter);
    app.get('/ping', (_req, res) => res.json({ ok: true }));
    return app;
  };

  it('stops a visitor once the configured general limit is used, with the standard error shape', async () => {
    process.env['RATE_LIMIT_MAX'] = '12';
    const app = appWith(createRateLimiter());
    for (let i = 0; i < 12; i += 1) expect((await request(app).get('/ping')).status).toBe(200);
    const blocked = await request(app).get('/ping');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });

  it('keeps an explicit limit as it is: the sign-in limits are fixed on purpose', async () => {
    process.env['RATE_LIMIT_MAX'] = '20000';
    const app = appWith(createRateLimiter({ limit: 3 }));
    for (let i = 0; i < 3; i += 1) expect((await request(app).get('/ping')).status).toBe(200);
    expect((await request(app).get('/ping')).status).toBe(429);
  });
});
