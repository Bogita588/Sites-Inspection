import { withTransaction } from '../../database/transaction.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { isUniqueViolation } from '../../shared/utils/db-errors.js';
import { recordAudit } from '../audit-logs/index.js';
import { cancelOpenTokens, issueUserToken, revokeAllSessions, sendAccountEmail } from '../auth/index.js';
import * as repo from './users.repository.js';
import type { CreateUserInput, ListQuery, UpdateUserInput } from './users.validation.js';

export interface RequestMeta {
  requestId: string;
}

/**
 * Creates an invited user with no password. The invitation is emailed to them from PLENG's account emails when that is set up. The token is also
 * returned once, to the administrator, who can pass it on by hand; `emailed` says whether the email was accepted.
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
          jobTitle: input.jobTitle || null,
          primaryDisciplineId: discipline?.id ?? null,
          usualRoleKey: input.usualRoleKey ?? null,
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
    const user = await repo.findUser(userId);
    const emailed = user ? await sendAccountEmail({ kind: 'invite', email: user.email, fullName: user.fullName, token: invite.token, expiresAt: invite.expiresAt }) : false;
    return { user, invite: { ...invite, emailed } };
  } catch (error) {
    if (isUniqueViolation(error)) throw new ConflictError('A user with this email already exists');
    throw error;
  }
}

export async function listUsers(query: ListQuery) {
  const rows = await repo.listUsers({ organisationId: query.organisationId }, { limit: query.limit, offset: query.offset });
  const roles = await repo.systemRolesFor(rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, systemRoles: roles.get(r.id) ?? [] }));
}

async function findUserOrThrow(id: string) {
  const user = await repo.findUser(id);
  if (!user) throw new NotFoundError('User not found');
  return user;
}

/** One person with their platform roles and the projects they are on. */
export async function getUser(id: string) {
  const user = await findUserOrThrow(id);
  const roles = await repo.systemRolesFor([id]);
  return { ...user, systemRoles: roles.get(id) ?? [], memberships: await repo.listMemberships(id) };
}

/**
 * Edits who a person is. Their organisation can only change while they are on no active project,
 * because project membership is tied to the organisation they were added under. Their email, which is their sign-in address, can be
 * corrected for anyone but oneself; any invitation or reset link already sent to the old address stops working.
 */
export async function updateUser(actor: AuthContext, id: string, input: UpdateUserInput, meta: RequestMeta) {
  const user = await findUserOrThrow(id);
  const patch: Parameters<typeof repo.updateUser>[1] = {};
  const previous: Record<string, unknown> = {};
  const next: Record<string, unknown> = {};

  if (input.fullName !== undefined && input.fullName !== user.fullName) {
    patch.fullName = input.fullName; previous['fullName'] = user.fullName; next['fullName'] = input.fullName;
  }
  let emailChanged = false;
  if (input.email !== undefined && input.email.trim().toLowerCase() !== user.email) {
    if (id === actor.userId) throw new ValidationError('You cannot change your own sign-in email here. Ask another administrator.');
    patch.email = input.email.trim().toLowerCase(); previous['email'] = user.email; next['email'] = patch.email;
    emailChanged = true;
  }
  if (input.phone !== undefined && (input.phone || null) !== user.phone) {
    patch.phone = input.phone || null; previous['phone'] = user.phone; next['phone'] = patch.phone;
  }
  if (input.jobTitle !== undefined && (input.jobTitle || null) !== (user.jobTitle ?? null)) {
    patch.jobTitle = input.jobTitle || null; previous['jobTitle'] = user.jobTitle ?? null; next['jobTitle'] = patch.jobTitle;
  }
  if (input.primaryDisciplineKey !== undefined) {
    const discipline = input.primaryDisciplineKey ? await repo.findDisciplineByKey(input.primaryDisciplineKey) : null;
    if (input.primaryDisciplineKey && !discipline) throw new ValidationError(`Unknown discipline "${input.primaryDisciplineKey}"`);
    if ((discipline?.id ?? null) !== (user.primaryDisciplineId ?? null)) {
      patch.primaryDisciplineId = discipline?.id ?? null;
      previous['primaryDisciplineId'] = user.primaryDisciplineId ?? null; next['primaryDisciplineId'] = patch.primaryDisciplineId;
    }
  }
  if (input.usualRoleKey !== undefined && (input.usualRoleKey ?? null) !== (user.usualRoleKey ?? null)) {
    patch.usualRoleKey = input.usualRoleKey ?? null;
    previous['usualRoleKey'] = user.usualRoleKey ?? null; next['usualRoleKey'] = patch.usualRoleKey;
  }
  if (input.organisationId !== undefined && input.organisationId !== user.organisationId) {
    if (!(await repo.organisationExists(input.organisationId))) throw new ValidationError('Unknown organisation');
    if ((await repo.countActiveMemberships(id)) > 0) {
      throw new ConflictError('This person is on active projects. Remove them from those projects before changing their organisation.');
    }
    patch.organisationId = input.organisationId; previous['organisationId'] = user.organisationId; next['organisationId'] = input.organisationId;
  }
  if (Object.keys(patch).length === 0) return getUser(id);

  try {
    await withTransaction(async (tx) => {
      await repo.updateUser(id, patch, tx);
      if (emailChanged) await cancelOpenTokens(id, tx);
      await recordAudit(tx, { actorUserId: actor.userId, action: 'user.updated', entityType: 'user', entityId: id, previousValue: previous, newValue: next, requestId: meta.requestId });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ConflictError('A user with this email already exists');
    throw error;
  }
  return getUser(id);
}

/** A fresh invitation link for someone who has not accepted yet. The old link stops working. */
export async function resendInvite(actor: AuthContext, id: string, meta: RequestMeta) {
  const user = await findUserOrThrow(id);
  if (user.status !== 'invited') throw new ConflictError('Only a person who has not accepted their invitation can be sent a new one');
  const invite = await withTransaction(async (tx) => {
    const token = await issueUserToken(id, 'invite', actor.userId, tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'user.invite_resent', entityType: 'user', entityId: id, requestId: meta.requestId });
    return token;
  });
  const emailed = await sendAccountEmail({ kind: 'invite', email: user.email, fullName: user.fullName, token: invite.token, expiresAt: invite.expiresAt });
  return { user, invite: { ...invite, emailed } };
}

async function systemRoleOrThrow(key: string) {
  const roleId = await repo.findSystemRoleId(key);
  if (!roleId) throw new NotFoundError(`Role "${key}" is not set up`);
  return roleId;
}

export async function grantSystemRole(actor: AuthContext, id: string, roleKey: string, meta: RequestMeta) {
  await findUserOrThrow(id);
  const roleId = await systemRoleOrThrow(roleKey);
  await withTransaction(async (tx) => {
    if (!(await repo.grantSystemRole(id, roleId, actor.userId, tx))) throw new ConflictError('The person already has this role');
    await recordAudit(tx, { actorUserId: actor.userId, action: 'user.system_role_granted', entityType: 'user', entityId: id, newValue: { role: roleKey }, requestId: meta.requestId });
  });
  return getUser(id);
}

/** Nobody can remove their own platform role, and the last active ICT administrator can never be removed. */
export async function revokeSystemRole(actor: AuthContext, id: string, roleKey: string, meta: RequestMeta) {
  if (id === actor.userId) throw new ValidationError('You cannot remove your own platform role. Ask another administrator.');
  const user = await findUserOrThrow(id);
  const roleId = await systemRoleOrThrow(roleKey);
  await withTransaction(async (tx) => {
    if (roleKey === 'ict_admin' && user.status === 'active' && (await repo.countActiveHolders(roleId, tx)) <= 1) {
      throw new ConflictError('This is the last active ICT administrator and cannot be removed.');
    }
    if (!(await repo.revokeSystemRole(id, roleId, tx))) throw new ConflictError('The person does not have this role');
    await recordAudit(tx, { actorUserId: actor.userId, action: 'user.system_role_revoked', entityType: 'user', entityId: id, previousValue: { role: roleKey }, requestId: meta.requestId });
  });
  return getUser(id);
}

/** Disabling signs the person out of every device immediately. */
export async function setStatus(actor: AuthContext, id: string, status: 'active' | 'disabled', meta: RequestMeta) {
  if (id === actor.userId) throw new ValidationError('You cannot change your own status');
  const user = await findUserOrThrow(id);
  if (user.status === 'invited') throw new ConflictError('This person has not accepted their invitation yet');
  if (user.status === status) throw new ConflictError(`This person is already ${status === 'active' ? 'active' : status === 'disabled' ? 'disabled' : 'invited'}`);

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
  const user = await findUserOrThrow(id);
  if (user.status !== 'active') throw new ConflictError('Only an active user can have their password reset');
  const token = await withTransaction(async (tx) => {
    const issued = await issueUserToken(id, 'password_reset', actor.userId, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      action: 'user.password_reset_issued',
      entityType: 'user',
      entityId: id,
      requestId: meta.requestId,
    });
    return issued;
  });
  const emailed = await sendAccountEmail({ kind: 'password_reset', email: user.email, fullName: user.fullName, token: token.token, expiresAt: token.expiresAt });
  return { ...token, emailed };
}
