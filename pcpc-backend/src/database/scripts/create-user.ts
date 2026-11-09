import { parseArgs } from 'node:util';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { logger } from '../../config/logger.js';
import { hashPassword } from '../../features/auth/index.js';
import { closeDatabase, db } from '../index.js';
import { roles, userSystemRoles } from '../schema/access-control.js';
import { organisations } from '../schema/organisations.js';
import { users } from '../schema/users.js';
import { ORGANISATION_TYPES, type OrganisationType } from '../../shared/constants/database.js';

// Usage (run `pnpm db:seed` first):
//   pnpm user:create --email a@pleng.co.ke --name "Full Name" --org "PLENG" \
//     --org-type pleng --password "at-least-12-chars" [--system-role ict_admin]

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      name: { type: 'string' },
      org: { type: 'string' },
      'org-type': { type: 'string', default: 'pleng' },
      password: { type: 'string' },
      'system-role': { type: 'string' },
    },
  });

  const { email, name, org, password } = values;
  if (!email || !name || !org || !password) {
    throw new Error('Required: --email --name --org --password');
  }
  if (password.length < 12) throw new Error('Password must be at least 12 characters');
  const orgType = values['org-type'] ?? 'pleng';
  if (!(ORGANISATION_TYPES as readonly string[]).includes(orgType)) {
    throw new Error(`--org-type must be one of: ${ORGANISATION_TYPES.join(', ')}`);
  }

  const passwordHash = await hashPassword(password);

  await db.transaction(async (tx) => {
    let [organisation] = await tx
      .select({ id: organisations.id })
      .from(organisations)
      .where(and(eq(sql`lower(${organisations.name})`, org.toLowerCase()), isNull(organisations.deletedAt)))
      .limit(1);
    organisation ??= (
      await tx.insert(organisations).values({ name: org, type: orgType as OrganisationType }).returning({ id: organisations.id })
    )[0];
    if (!organisation) throw new Error('Could not create organisation');

    const [user] = await tx
      .insert(users)
      .values({
        organisationId: organisation.id,
        email: email.trim().toLowerCase(),
        passwordHash,
        fullName: name,
        status: 'active',
      })
      .returning({ id: users.id });
    if (!user) throw new Error('Could not create user');

    const systemRole = values['system-role'];
    if (systemRole) {
      const [role] = await tx
        .select({ id: roles.id })
        .from(roles)
        .where(and(eq(roles.key, systemRole), eq(roles.scope, 'system')));
      if (!role) throw new Error(`System role "${systemRole}" not found (did you run db:seed?)`);
      await tx.insert(userSystemRoles).values({ userId: user.id, roleId: role.id });
    }
    logger.info({ userId: user.id, organisationId: organisation.id, email }, 'User created');
  });
}

main()
  .catch((error: unknown) => {
    logger.error({ err: error }, 'create-user failed');
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
