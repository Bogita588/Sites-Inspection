import { and, eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { idempotencyKeys } from '../../src/database/schema/index.js';
import { begin, complete, find } from '../../src/features/idempotency/index.js';
import { ConflictError } from '../../src/shared/errors/conflict-error.js';
import { insertUser, resetDatabase } from '../setup/db.js';

let userId: string;

beforeEach(async () => {
  await resetDatabase();
  userId = await insertUser();
});

async function expireKey(key: string): Promise<void> {
  await db
    .update(idempotencyKeys)
    .set({ expiresAt: sql`now() - interval '1 minute'` })
    .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)));
}

describe('idempotency', () => {
  it('returns new, then replays the stored response after complete', async () => {
    expect(await begin(userId, 'key-1', 'hash-a')).toEqual({ status: 'new' });

    await complete(userId, 'key-1', 201, { id: 'created-1' });

    expect(await begin(userId, 'key-1', 'hash-a')).toEqual({
      status: 'replay',
      responseStatus: 201,
      responseBody: { id: 'created-1' },
    });
    const stored = await find(userId, 'key-1');
    expect(stored?.responseStatus).toBe(201);
  });

  it('throws ConflictError for the same key with a different request hash', async () => {
    await begin(userId, 'key-2', 'hash-a');
    await expect(begin(userId, 'key-2', 'hash-b')).rejects.toBeInstanceOf(ConflictError);

    await complete(userId, 'key-2', 200, { ok: true });
    await expect(begin(userId, 'key-2', 'hash-b')).rejects.toBeInstanceOf(ConflictError);
  });

  it('returns in_progress while the first request has not completed', async () => {
    await begin(userId, 'key-3', 'hash-a');
    expect(await begin(userId, 'key-3', 'hash-a')).toEqual({ status: 'in_progress' });
  });

  it('gives exactly one new among 20 concurrent begin calls for one new key', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => begin(userId, 'key-race', 'hash-a')),
    );
    expect(results.filter((result) => result.status === 'new')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'in_progress')).toHaveLength(19);
    const rows = await db.select().from(idempotencyKeys).where(eq(idempotencyKeys.key, 'key-race'));
    expect(rows).toHaveLength(1);
  });

  it('resets an expired key and returns new, for the same and for a different hash', async () => {
    // Same hash.
    await begin(userId, 'key-exp-same', 'hash-a');
    await complete(userId, 'key-exp-same', 200, { old: true });
    await expireKey('key-exp-same');
    expect(await begin(userId, 'key-exp-same', 'hash-a')).toEqual({ status: 'new' });
    const resetSame = await find(userId, 'key-exp-same');
    expect(resetSame?.responseStatus).toBeNull();
    expect(resetSame?.responseBody).toBeNull();
    expect(resetSame!.expiresAt.getTime()).toBeGreaterThan(Date.now());

    // Different hash.
    await begin(userId, 'key-exp-diff', 'hash-a');
    await complete(userId, 'key-exp-diff', 200, { old: true });
    await expireKey('key-exp-diff');
    expect(await begin(userId, 'key-exp-diff', 'hash-b')).toEqual({ status: 'new' });
    const resetDiff = await find(userId, 'key-exp-diff');
    expect(resetDiff?.requestHash).toBe('hash-b');
    expect(resetDiff?.responseStatus).toBeNull();
    expect(resetDiff?.responseBody).toBeNull();

    // Still exactly one row per key: reset in place, no duplicate.
    const rows = await db.select().from(idempotencyKeys).where(eq(idempotencyKeys.userId, userId));
    expect(rows).toHaveLength(2);
  });
});
