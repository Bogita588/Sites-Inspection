import { parseArgs } from 'node:util';
import { eq, sql } from 'drizzle-orm';
import { issueUserToken } from '../../features/auth/index.js';
import { logger } from '../../config/logger.js';
import { closeDatabase, db } from '../index.js';
import { auditLogs } from '../schema/cross-cutting.js';
import { users } from '../schema/users.js';

// A one-time password-reset link for someone who already has an account but cannot sign in (forgotten password,
// no self-service reset page yet). Prints the raw token once; nothing is stored or logged in readable form.
// The person opens <web app address>/reset-password?token=<token> and chooses their own new password. The link
// expires on its own (see RESET_TTL_MS in auth.service.ts) and can be used once.
//   pnpm user:reset-password --email someone@pleng.net

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { email: { type: 'string' } } });
  const email = values.email?.trim().toLowerCase();
  if (!email) throw new Error('Required: --email');

  const [user] = await db
    .select({ id: users.id, status: users.status, fullName: users.fullName })
    .from(users)
    .where(eq(sql`lower(${users.email})`, email));
  if (!user) throw new Error(`No account with email ${email}`);
  if (user.status !== 'active') throw new Error(`This account is "${user.status}", not active. Only an active account can have its password reset.`);

  const { token, expiresAt } = await db.transaction(async (tx) => {
    const issued = await issueUserToken(user.id, 'password_reset', null, tx);
    await tx.insert(auditLogs).values({
      actorUserId: null,
      action: 'user.password_reset_issued',
      entityType: 'user',
      entityId: user.id,
      newValue: { issuedBy: 'ops script (no HTTP admin session available)' },
    });
    return issued;
  });

  logger.info({ userId: user.id, fullName: user.fullName, expiresAt }, 'Password-reset token issued (not shown in logs)');
  // The only place the raw token appears: this one line of stdout, for the operator to hand to the account holder.
  console.log(`TOKEN=${token}`);
  console.log(`EXPIRES_AT=${expiresAt.toISOString()}`);
}

main()
  .catch((error: unknown) => {
    logger.error({ err: error }, 'issue-password-reset failed');
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
