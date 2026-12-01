import { env } from '../../config/env.js';
import { withTransaction, type DbExecutor, type Tx } from '../../database/transaction.js';
import { UnauthorizedError } from '../../shared/errors/unauthorized-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import { newId } from '../../shared/utils/uuid.js';
import { recordAudit } from '../audit-logs/index.js';
import { getAccessSummary } from '../authorization/index.js';
import { sendAccountEmail } from './account-email.js';
import * as repo from './auth.repository.js';
import { getDummyHash, hashPassword, verifyPassword } from './password.js';
import { hashToken, newOpaqueToken, newRefreshToken, signAccessToken, verifyAccessToken } from './tokens.js';
import type { AuthContext } from '../../shared/types/express-auth.js';

const MAX_FAILED_LOGINS = 5;
const LOCK_MS = 15 * 60 * 1000;

export interface RequestMeta {
  requestId: string;
  userAgent: string | null;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  user: AuthContext;
}

const invalidCredentials = () => new UnauthorizedError('Invalid email or password');
const invalidSession = () => new UnauthorizedError('Your session has ended. Sign in again.');

function refreshExpiry(now: Date): Date {
  return new Date(now.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

function toContext(user: { id: string; organisationId: string; email: string; fullName: string }): AuthContext {
  return { userId: user.id, organisationId: user.organisationId, email: user.email, fullName: user.fullName };
}

// All audit writes for auth go through here, inside the caller's transaction.
async function audit(
  tx: Tx,
  entry: { action: string; userId: string; actorUserId: string | null; requestId: string; metadata?: Record<string, unknown> },
): Promise<void> {
  await recordAudit(tx, {
    actorUserId: entry.actorUserId,
    action: entry.action,
    entityType: 'user',
    entityId: entry.userId,
    projectId: null,
    previousValue: null,
    newValue: null,
    reason: null,
    requestId: entry.requestId,
    metadata: entry.metadata ?? null,
  });
}

export async function login(email: string, password: string, meta: RequestMeta): Promise<Session> {
  const user = await repo.findUserByEmailForLogin(email);
  if (!user?.passwordHash) {
    await verifyPassword(password, await getDummyHash());
    throw invalidCredentials();
  }

  const passwordOk = await verifyPassword(password, user.passwordHash);
  const now = new Date();
  const locked = user.lockedUntil !== null && user.lockedUntil > now;

  if (!passwordOk) {
    if (!locked) {
      await withTransaction(async (tx) => {
        const failures = await repo.recordLoginFailure(user.id, MAX_FAILED_LOGINS, LOCK_MS, tx);
        await audit(tx, {
          action: 'auth.login_failed',
          userId: user.id,
          actorUserId: null,
          requestId: meta.requestId,
          metadata: { failures },
        });
      });
    }
    throw invalidCredentials();
  }
  // Same message for locked and disabled accounts so state is not revealed.
  if (locked || user.status !== 'active') throw invalidCredentials();

  const refresh = newRefreshToken();
  await withTransaction(async (tx) => {
    await repo.recordLoginSuccess(user.id, now, tx);
    await repo.insertRefreshToken(
      {
        userId: user.id,
        familyId: newId(),
        tokenHash: refresh.hash,
        expiresAt: refreshExpiry(now),
        userAgent: meta.userAgent,
      },
      tx,
    );
    await audit(tx, { action: 'auth.login', userId: user.id, actorUserId: user.id, requestId: meta.requestId });
  });

  return { accessToken: await signAccessToken(user.id), refreshToken: refresh.raw, user: toContext(user) };
}

async function revokeFamilyAndAudit(familyId: string, userId: string, action: string, meta: RequestMeta): Promise<void> {
  await withTransaction(async (tx) => {
    await repo.revokeFamily(familyId, new Date(), tx);
    await audit(tx, { action, userId, actorUserId: null, requestId: meta.requestId });
  });
}

/** Rotates the refresh token. Presenting a used or revoked token revokes the whole family. */
export async function refresh(rawToken: string, meta: RequestMeta): Promise<Session> {
  const row = await repo.findRefreshTokenByHash(hashToken(rawToken));
  if (!row) throw invalidSession();

  const now = new Date();
  if (row.usedAt || row.revokedAt) {
    await revokeFamilyAndAudit(row.familyId, row.userId, 'auth.refresh_reuse_detected', meta);
    throw invalidSession();
  }
  if (row.expiresAt <= now) throw invalidSession();

  const user = await repo.findUserById(row.userId);
  if (user?.status !== 'active') {
    await revokeFamilyAndAudit(row.familyId, row.userId, 'auth.refresh_rejected_inactive_user', meta);
    throw invalidSession();
  }

  const next = newRefreshToken();
  const claimed = await withTransaction(async (tx) => {
    const ok = await repo.markRefreshTokenUsed(row.id, now, tx);
    if (!ok) return false;
    await repo.insertRefreshToken(
      {
        userId: row.userId,
        familyId: row.familyId,
        tokenHash: next.hash,
        expiresAt: refreshExpiry(now),
        userAgent: meta.userAgent,
      },
      tx,
    );
    return true;
  });

  if (!claimed) {
    // Lost a race with another use of the same token: treat as reuse.
    await revokeFamilyAndAudit(row.familyId, row.userId, 'auth.refresh_reuse_detected', meta);
    throw invalidSession();
  }

  return { accessToken: await signAccessToken(user.id), refreshToken: next.raw, user: toContext(user) };
}

/** Idempotent: an unknown or missing token is not an error. */
export async function logout(rawToken: string | undefined, meta: RequestMeta): Promise<void> {
  if (!rawToken) return;
  const row = await repo.findRefreshTokenByHash(hashToken(rawToken));
  if (!row) return;
  await withTransaction(async (tx) => {
    await repo.revokeFamily(row.familyId, new Date(), tx);
    await audit(tx, { action: 'auth.logout', userId: row.userId, actorUserId: row.userId, requestId: meta.requestId });
  });
}

/** For password changes and disabling accounts: ends every session of a user. */
export async function revokeAllSessions(userId: string, executor?: DbExecutor): Promise<void> {
  await repo.revokeAllForUser(userId, new Date(), executor);
}

/** Validates an access token and loads the active user. Null when anything is wrong. */
export async function authenticateAccessToken(token: string): Promise<AuthContext | null> {
  const userId = await verifyAccessToken(token);
  if (!userId) return null;
  const user = await repo.findUserById(userId);
  return user?.status === 'active' ? toContext(user) : null;
}

export async function getProfile(userId: string) {
  const user = await repo.findUserById(userId);
  if (!user) throw new UnauthorizedError();
  return {
    // The person's own discipline (for example Architect), which new observations and instructions start with.
    user: { ...toContext(user), primaryDisciplineId: user.primaryDisciplineId ?? null },
    access: await getAccessSummary(userId),
  };
}

// ---- invitations, password resets, password changes ----------------------------

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 24 * 60 * 60 * 1000;
const invalidToken = () => new UnauthorizedError('This link is invalid or has expired');

/**
 * Creates a one-time token for an invitation or a password reset and cancels older open ones.
 * The raw token is returned once. Until email delivery exists, an administrator passes it on.
 */
export async function issueUserToken(
  userId: string,
  purpose: 'invite' | 'password_reset',
  createdBy: string | null,
  tx: Tx,
): Promise<{ token: string; expiresAt: Date }> {
  const now = new Date();
  const token = newOpaqueToken();
  const expiresAt = new Date(now.getTime() + (purpose === 'invite' ? INVITE_TTL_MS : RESET_TTL_MS));
  await repo.expireOpenTokens(userId, purpose, now, tx);
  await repo.insertUserToken({ userId, purpose, tokenHash: token.hash, expiresAt, createdBy }, tx);
  return { token: token.raw, expiresAt };
}

/**
 * Cancels every unused invitation and password-reset link of a person. For when their email address is corrected: a link already sent
 * to the old address must stop working.
 */
export async function cancelOpenTokens(userId: string, executor?: DbExecutor): Promise<void> {
  const now = new Date();
  await repo.expireOpenTokens(userId, 'invite', now, executor);
  await repo.expireOpenTokens(userId, 'password_reset', now, executor);
}

/**
 * Self-service "forgot your password": if an active account exists with this email, it is emailed a one-time reset link. Resolves the
 * same way whether the email matches an account, matches one that is invited or disabled, or matches nothing at all, so the response to
 * the caller never reveals which addresses are registered. The account holder, not an administrator, is the actor on the audit entry.
 */
export async function requestPasswordReset(email: string, meta: RequestMeta): Promise<void> {
  const user = await repo.findUserByEmailForLogin(email);
  if (!user || user.status !== 'active') return;
  const { token, expiresAt } = await withTransaction(async (tx) => {
    const issued = await issueUserToken(user.id, 'password_reset', null, tx);
    await audit(tx, { action: 'auth.password_reset_requested', userId: user.id, actorUserId: user.id, requestId: meta.requestId });
    return issued;
  });
  await sendAccountEmail({ kind: 'password_reset', email: user.email, fullName: user.fullName, token, expiresAt });
}

async function consumeToken(rawToken: string, purpose: 'invite' | 'password_reset', now: Date) {
  const row = await repo.findUserToken(hashToken(rawToken));
  if (!row || row.purpose !== purpose || row.usedAt || row.expiresAt <= now) throw invalidToken();
  const user = await repo.findUserById(row.userId);
  if (!user) throw invalidToken();
  return { row, user };
}

export async function acceptInvite(rawToken: string, password: string, meta: RequestMeta): Promise<void> {
  const now = new Date();
  const { row, user } = await consumeToken(rawToken, 'invite', now);
  if (user.status !== 'invited') throw invalidToken();
  const passwordHash = await hashPassword(password);
  await withTransaction(async (tx) => {
    if (!(await repo.markUserTokenUsed(row.id, now, tx))) throw invalidToken();
    await repo.setPassword(user.id, passwordHash, true, tx);
    await audit(tx, { action: 'auth.invite_accepted', userId: user.id, actorUserId: user.id, requestId: meta.requestId });
  });
}

/** Ends every session, so whoever held the old password is signed out. */
export async function resetPassword(rawToken: string, password: string, meta: RequestMeta): Promise<void> {
  const now = new Date();
  const { row, user } = await consumeToken(rawToken, 'password_reset', now);
  if (user.status !== 'active') throw invalidToken();
  const passwordHash = await hashPassword(password);
  await withTransaction(async (tx) => {
    if (!(await repo.markUserTokenUsed(row.id, now, tx))) throw invalidToken();
    await repo.setPassword(user.id, passwordHash, false, tx);
    await repo.revokeAllForUser(user.id, now, tx);
    await audit(tx, { action: 'auth.password_reset', userId: user.id, actorUserId: user.id, requestId: meta.requestId });
  });
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string, meta: RequestMeta): Promise<void> {
  const credentials = await repo.findCredentials(userId);
  if (!credentials?.passwordHash || !(await verifyPassword(currentPassword, credentials.passwordHash))) {
    throw new ValidationError('The current password is incorrect');
  }
  if (currentPassword === newPassword) throw new ValidationError('Choose a password you have not used just now');
  const passwordHash = await hashPassword(newPassword);
  await withTransaction(async (tx) => {
    await repo.setPassword(userId, passwordHash, false, tx);
    await repo.revokeAllForUser(userId, new Date(), tx);
    await audit(tx, { action: 'auth.password_changed', userId, actorUserId: userId, requestId: meta.requestId });
  });
}
