import { withTransaction } from '../../database/transaction.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { isUniqueViolation } from '../../shared/utils/db-errors.js';
import { recordAudit } from '../audit-logs/index.js';
import { issueUserToken, revokeAllSessions } from '../auth/index.js';
import * as repo from './users.repository.js';
import type { CreateUserInput, ListQuery } from './users.validation.js';

export interface RequestMeta {
  requestId: string;
}

/**
 * Creates an invited user with no password. The invitation token is returned once, to the
 * administrator, who passes it on until email delivery exists.
 */
export async function createUser(actor: AuthContext, input: CreateUserInput, meta: RequestMeta) {
  if (!(await repo.organisationExists(input.organisationId))) throw new ValidationError('Unknown organisation');
  const discipline = input.primaryDisciplineKey ? await repo.findDisciplineByKey(input.primaryDisciplineKey) : null;
  if (input.primaryDisciplineKey && !discipline) throw new ValidationError(`Unknown discipline "${input.primaryDisciplineKey}"`);

  try {
    const { userId, invite } = await withTransaction(async (tx) => {
      const id = await repo.insertUser(
        {
          organisationId: input.organisationId,
          email: input.email.trim().toLowerCase(),
          fullName: input.fullName,
          phone: input.phone ?? null,
          primaryDisciplineId: discipline?.id ?? null,
        },
        tx,
      );
      const token = await issueUserToken(id, 'invite', actor.userId, tx);
      await recordAudit(tx, {
        actorUserId: actor.userId,
        action: 'user.created',
        entityType: 'user',
        entityId: id,
        newValue: { organisationId: input.organisationId, status: 'invited' },
        requestId: meta.requestId,
      });
      return { userId: id, invite: token };
    });
    return { user: await repo.findUser(userId), invite };
  } catch (error) {
    if (isUniqueViolation(error)) throw new ConflictError('A user with this email already exists');
    throw error;
  }
}

export function listUsers(query: ListQuery) {
  return repo.listUsers({ organisationId: query.organisationId }, { limit: query.limit, offset: query.offset });
}

export async function getUser(id: string) {
  const user = await repo.findUser(id);
  if (!user) throw new NotFoundError('User not found');
  return user;
}

/** Disabling signs the person out of every device immediately. */
export async function setStatus(actor: AuthContext, id: string, status: 'active' | 'disabled', meta: RequestMeta) {
  if (id === actor.userId) throw new ValidationError('You cannot change your own status');
  const user = await getUser(id);
  if (user.status === 'invited') throw new ConflictError('This person has not accepted their invitation yet');
  if (user.status === status) throw new ConflictError(`The user is already ${status}`);

  await withTransaction(async (tx) => {
    await repo.setStatus(id, status, tx);
    if (status === 'disabled') await revokeAllSessions(id, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: `user.${status === 'disabled' ? 'disabled' : 'enabled'}`,
      entityType: 'user',
      entityId: id,
      previousValue: { status: user.status },
      newValue: { status },
      requestId: meta.requestId,
    });
  });
  return getUser(id);
}

/** Starts a password reset for an active user. Returns a one-time token for the administrator to pass on. */
export async function issuePasswordReset(actor: AuthContext, id: string, meta: RequestMeta) {
  const user = await getUser(id);
  if (user.status !== 'active') throw new ConflictError('Only an active user can have their password reset');
  return withTransaction(async (tx) => {
    const token = await issueUserToken(id, 'password_reset', actor.userId, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'user.password_reset_issued',
      entityType: 'user',
      entityId: id,
      requestId: meta.requestId,
    });
    return token;
  });
}
