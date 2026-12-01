import { parseArgs } from 'node:util';
import { eq } from 'drizzle-orm';
import { addSitePerson } from '../../features/projects/projects.service.js';
import { logger } from '../../config/logger.js';
import { closeDatabase, db } from '../index.js';
import { users } from '../schema/users.js';

// Registers a person on a project (contractor/client/beneficiary representative, or clerk of works), the same
// business logic as "Add person on site" in the app. For use when no browser session is available to drive it.
// The acting user must genuinely hold project:edit (or, for a contractor representative, the matching permission);
// this is enforced by the same service function the app calls, not bypassed.
//   pnpm site-person:add --actor <userId> --project <projectId> --org <projectOrganisationId> \
//     --role contractor_representative --email a@b.test --name "Full Name" [--phone "+254..."] [--job "Title"]

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      actor: { type: 'string' },
      project: { type: 'string' },
      org: { type: 'string' },
      role: { type: 'string' },
      email: { type: 'string' },
      name: { type: 'string' },
      phone: { type: 'string' },
      job: { type: 'string' },
    },
  });
  const { actor, project, org, role, email, name } = values;
  if (!actor || !project || !org || !role || !email || !name) {
    throw new Error('Required: --actor --project --org --role --email --name');
  }

  const [actorRow] = await db
    .select({ id: users.id, organisationId: users.organisationId, email: users.email, fullName: users.fullName })
    .from(users)
    .where(eq(users.id, actor));
  if (!actorRow) throw new Error(`No account with id ${actor}`);

  const result = await addSitePerson(
    { userId: actorRow.id, organisationId: actorRow.organisationId, email: actorRow.email, fullName: actorRow.fullName },
    project,
    {
      fullName: name,
      email,
      roleKey: role as never,
      projectOrganisationId: org,
      ...(values.phone ? { phone: values.phone } : {}),
      ...(values.job ? { jobTitle: values.job } : {}),
    },
    { requestId: 'ops-script' },
  );
  logger.info({ userId: result.userId, roleKey: result.roleKey }, 'Person added to the project');
  console.log(`USER_ID=${result.userId}`);
  console.log(`MEMBER_ID=${result.memberId}`);
  console.log(`INVITE_TOKEN=${result.invite.token}`);
  console.log(`INVITE_EXPIRES_AT=${result.invite.expiresAt.toISOString()}`);
}

main()
  .catch((error: unknown) => {
    logger.error({ err: error }, 'add-site-person failed');
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
