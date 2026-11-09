import { and, eq, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import { idempotencyKeys } from '../../database/schema/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import type { IdempotencyRecord } from './idempotency.types.js';

export const idempotencyRepository = {
  /**
   * ONE statement. It either inserts a new key or resets an EXPIRED key in
   * place: new request_hash, response cleared, created_at and expires_at
   * renewed. Returns true when this caller now owns the key.
   * The unique index on (user_id, key) arbitrates concurrent callers, so there
   * is no read-then-insert race. An unexpired existing key is left untouched
   * and false is returned.
   */
  async claim(
    userId: string,
    key: string,
    requestHash: string,
    expiresAt: Date,
    tx: DbExecutor = db,
  ): Promise<boolean> {
    const rows = await tx
      .insert(idempotencyKeys)
      .values({ userId, key, requestHash, expiresAt })
      .onConflictDoUpdate({
        target: [idempotencyKeys.userId, idempotencyKeys.key],
        set: {
          requestHash: sql`excluded.request_hash`,
          responseStatus: null,
          responseBody: null,
          createdAt: sql`now()`,
          expiresAt: sql`excluded.expires_at`,
        },
        setWhere: sql`${idempotencyKeys.expiresAt} <= now()`,
      })
      .returning({ id: idempotencyKeys.id });
    return rows.length > 0;
  },

  async find(userId: string, key: string, tx: DbExecutor = db): Promise<IdempotencyRecord | null> {
    const [row] = await tx
      .select()
      .from(idempotencyKeys)
      .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)))
      .limit(1);
    return row ?? null;
  },

  async saveResponse(
    userId: string,
    key: string,
    responseStatus: number,
    responseBody: unknown,
    tx: DbExecutor = db,
  ): Promise<boolean> {
    const rows = await tx
      .update(idempotencyKeys)
      .set({ responseStatus, responseBody })
      .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)))
      .returning({ id: idempotencyKeys.id });
    return rows.length > 0;
  },
};
