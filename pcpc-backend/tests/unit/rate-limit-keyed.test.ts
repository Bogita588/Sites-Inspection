import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createKeyedRateLimiter } from '../../src/middleware/rate-limit.js';

/** A tiny app with one route that is limited per guest page: three requests a minute. */
function app() {
  const server = express();
  const limit = createKeyedRateLimiter((req) => `guest:${String(req.params['token'])}`, { windowMs: 60_000, limit: 3 });
  server.get('/guest/:token', limit, (_req, res) => res.json({ ok: true }));
  return server;
}

describe('a rate limit counted per guest page', () => {
  it('stops one page after its allowance, with the same error shape as every other limit', async () => {
    const server = app();
    for (let i = 0; i < 3; i += 1) expect((await request(server).get('/guest/page-one')).status).toBe(200);
    const blocked = await request(server).get('/guest/page-one');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });

  it('gives every other page its own allowance, even from the same visitor address', async () => {
    const server = app();
    for (let i = 0; i < 4; i += 1) await request(server).get('/guest/busy-page');
    expect((await request(server).get('/guest/busy-page')).status).toBe(429);
    expect((await request(server).get('/guest/quiet-page')).status).toBe(200);
  });
});
