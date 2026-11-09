import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { refreshTokens } from '../../database/schema/auth.js';
import { users } from '../../database/schema/users.js';

export type RefreshTokenRow = typeof refreshTokens.$inferSelect;

const publicUserColumns = {
  id: users.id,
  organisationId: users.organisationId,
  email: users.email,
  fullName: users.fullName,
  status: users.status,
};

/** The only query that selects password_hash. Used by login. */
export async function findUserByEmailForLogin(email: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select({
      ...publicUserColumns,
      passwordHash: users.passwordHash,
      lockedUntil: users.lockedUntil,
    })
    .from(users)
    .where(and(eq(sql`lower(${users.email})`, email.trim().toLowerCase()), isNull(users.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function findUserById(id: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select(publicUserColumns)
    .from(users)
    .where(and(eq(users.id, id), isNull(users.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** Returns the new failure count and locks the account once the limit is reached. */
export async function recordLoginFailure(
  userId: string,
  maxFailures: number,
  lockMs: number,
  executor: DbExecutor = db,
): Promise<number> {
  const [row] = await executor
    .update(users)
    .set({ failedLoginCount: sql`${users.failedLoginCount} + 1` })
    .where(eq(users.id, userId))
    .returning({ failures: users.failedLoginCount });
  const failures = row?.failures ?? 0;
  if (failures >= maxFailures) {
    await executor
      .update(users)
      .set({ lockedUntil: new Date(Date.now() + lockMs) })
      .where(eq(users.id, userId));
  }
  return failures;
}

export async function recordLoginSuccess(userId: string, now: Date, executor: DbExecutor = db): Promise<void> {
  await executor
    .update(users)
    .set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: now })
    .where(eq(users.id, userId));
}

export async function insertRefreshToken(
  values: { userId: string; familyId: string; tokenHash: string; expiresAt: Date; userAgent: string | null },
  executor: DbExecutor = db,
): Promise<void> {
  await executor.insert(refreshTokens).values(values);
}

export async function findRefreshTokenByHash(tokenHash: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, tokenHash))
    .limit(1);
  return row ?? null;
}

/** Atomically claims a token. False means it was already used or revoked (reuse). */
export async function markRefreshTokenUsed(id: string, now: Date, executor: DbExecutor = db): Promise<boolean> {
  const rows = await executor
    .update(refreshTokens)
    .set({ usedAt: now })
    .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.usedAt), isNull(refreshTokens.revokedAt)))
    .returning({ id: refreshTokens.id });
  return rows.length > 0;
}

export async function revokeFamily(familyId: string, now: Date, executor: DbExecutor = db): Promise<void> {
  await executor
    .update(refreshTokens)
    .set({ revokedAt: now })
    .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
}

export async function revokeAllForUser(userId: string, now: Date, executor: DbExecutor = db): Promise<void> {
  await executor
    .update(refreshTokens)
    .set({ revokedAt: now })
    .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
}
