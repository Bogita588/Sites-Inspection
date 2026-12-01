import { parseArgs } from 'node:util';
import { eq } from 'drizzle-orm';
import { createPage } from '../../features/guest-pages/guest-pages.service.js';
import { logger } from '../../config/logger.js';
import { closeDatabase, db } from '../index.js';
import { users } from '../schema/users.js';

// Makes a guest page for a named outside contact on one inspection, the same business logic "Guest pages" on the
// inspection uses. For use when no browser session is available to drive it. The raw token is printed once, as
// the app itself does -- only its hash is stored.
//   pnpm guest-page:create --actor <userId> --project <projectId> --visit <siteVisitId> --recipient <userId>

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      actor: { type: 'string' },
      project: { type: 'string' },
      visit: { type: 'string' },
      recipient: { type: 'string' },
    },
  });
  const { actor, project, visit, recipient } = values;
  if (!actor || !project || !visit || !recipient) {
    throw new Error('Required: --actor --project --visit --recipient');
  }

  const [actorRow] = await db
    .select({ id: users.id, organisationId: users.organisationId, email: users.email, fullName: users.fullName })
    .from(users)
    .where(eq(users.id, actor));
  if (!actorRow) throw new Error(`No account with id ${actor}`);

  const result = await createPage(
    { userId: actorRow.id, organisationId: actorRow.organisationId, email: actorRow.email, fullName: actorRow.fullName },
    project,
    visit,
    { recipientUserId: recipient },
    { requestId: 'ops-script' },
  );
  logger.info({ pageId: result.id, audience: result.audience, recipientName: result.recipientName }, 'Guest page created');
  console.log(`PAGE_ID=${result.id}`);
  console.log(`AUDIENCE=${result.audience}`);
  console.log(`RECIPIENT=${result.recipientName}`);
  console.log(`TOKEN=${result.token}`);
  console.log(`EXPIRES_AT=${result.expiresAt.toISOString()}`);
}

main()
  .catch((error: unknown) => {
    logger.error({ err: error }, 'create-guest-page failed');
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
