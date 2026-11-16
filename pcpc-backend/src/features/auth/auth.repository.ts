import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { refreshTokens, userTokens } from '../../database/schema/auth.js';
import { users } from '../../database/schema/users.js';

export type RefreshTokenRow = typeof refreshTokens.$inferSelect;

const publicUserColumns = {
  id: users.id,
  organisationId: users.organisationId,
  email: users.email,
  fullName: users.fullName,
  status: users.status,
  primaryDisciplineId: users.primaryDisciplineId,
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

export type UserTokenRow = typeof userTokens.$inferSelect;

export async function insertUserToken(
  values: { userId: string; purpose: string; tokenHash: string; expiresAt: Date; createdBy: string | null },
  executor: DbExecutor = db,
): Promise<void> {
  await executor.insert(userTokens).values(values);
}

export async function findUserToken(tokenHash: string, executor: DbExecutor = db): Promise<UserTokenRow | null> {
  const [row] = await executor.select().from(userTokens).where(eq(userTokens.tokenHash, tokenHash)).limit(1);
  return row ?? null;
}

/** Single use: returns false when the token was already used. */
export async function markUserTokenUsed(id: string, now: Date, executor: DbExecutor = db): Promise<boolean> {
  const rows = await executor
    .update(userTokens)
    .set({ usedAt: now })
    .where(and(eq(userTokens.id, id), isNull(userTokens.usedAt)))
    .returning({ id: userTokens.id });
  return rows.length > 0;
}

/** Cancels every unused token of one purpose, so only the newest one works. */
export async function expireOpenTokens(userId: string, purpose: string, now: Date, executor: DbExecutor = db): Promise<void> {
  await executor
    .update(userTokens)
    .set({ usedAt: now })
    .where(and(eq(userTokens.userId, userId), eq(userTokens.purpose, purpose), isNull(userTokens.usedAt)));
}

export async function setPassword(
  userId: string,
  passwordHash: string,
  activate: boolean,
  executor: DbExecutor = db,
): Promise<void> {
  await executor
    .update(users)
    .set({
      passwordHash,
      failedLoginCount: 0,
      lockedUntil: null,
      updatedAt: new Date(),
      version: sql`${users.version} + 1`,
      ...(activate ? { status: 'active' } : {}),
    })
    .where(eq(users.id, userId));
}

export async function findCredentials(userId: string, executor: DbExecutor = db) {
  const [row] = await executor
    .select({ passwordHash: users.passwordHash, status: users.status })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  return row ?? null;
}
