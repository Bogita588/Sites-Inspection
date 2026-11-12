import { parseArgs } from 'node:util';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { hashPassword } from '../../features/auth/index.js';
import { closeDatabase, db } from '../index.js';
import { roles, userSystemRoles } from '../schema/access-control.js';
import { organisations } from '../schema/organisations.js';
import { projectMembers, projectOrganisations, projects } from '../schema/projects.js';
import { users } from '../schema/users.js';
import type { OrganisationType } from '../../shared/constants/database.js';

// DEV ONLY. Builds a demo project with one person in every role so the whole
// workflow can be tried with curl or a frontend. Safe to re-run.
//   pnpm demo:seed --password "a-long-demo-password"
// Logins: pm@demo.pleng.test, consultant@..., mce@... (the main consultant), cow@..., contractor@..., client@...

const DOMAIN = 'demo.pleng.test';

async function main(): Promise<void> {
  if (env.NODE_ENV === 'production') throw new Error('Refusing to create demo data in production');
  const { values } = parseArgs({ options: { password: { type: 'string' } } });
  if (!values.password || values.password.length < 12) throw new Error('--password is required (12+ characters)');
  const passwordHash = await hashPassword(values.password);

  await db.transaction(async (tx) => {
    async function org(name: string, type: OrganisationType) {
      const [found] = await tx
        .select({ id: organisations.id })
        .from(organisations)
        .where(and(eq(sql`lower(${organisations.name})`, name.toLowerCase()), isNull(organisations.deletedAt)))
        .limit(1);
      if (found) return found.id;
      const [created] = await tx.insert(organisations).values({ name, type }).returning({ id: organisations.id });
      if (!created) throw new Error(`Could not create ${name}`);
      return created.id;
    }
    const pleng = await org('PLENG', 'pleng');
    const builder = await org('Demo Builders Ltd', 'contractor');
    const clientOrg = await org('Demo Client Ltd', 'client');

    async function person(key: string, fullName: string, organisationId: string) {
      const email = `${key}@${DOMAIN}`;
      const [found] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(sql`lower(${users.email})`, email), isNull(users.deletedAt)))
        .limit(1);
      if (found) return found.id;
      const [created] = await tx
        .insert(users)
        .values({ organisationId, email, passwordHash, fullName, status: 'active' })
        .returning({ id: users.id });
      if (!created) throw new Error(`Could not create ${email}`);
      return created.id;
    }

    let [project] = await tx.select().from(projects).where(eq(projects.reference, 'PRJ-DEMO-001')).limit(1);
    project ??= (
      await tx
        .insert(projects)
        .values({ reference: 'PRJ-DEMO-001', name: 'Demo Office Block', lifecyclePhase: 'implementation', locationText: 'Nairobi' })
        .returning()
    )[0];
    if (!project) throw new Error('Could not create the demo project');
    const projectId = project.id;

    async function projectOrg(organisationId: string, projectRole: 'client' | 'contractor' | 'consultant') {
      const [found] = await tx
        .select({ id: projectOrganisations.id })
        .from(projectOrganisations)
        .where(and(eq(projectOrganisations.projectId, projectId), eq(projectOrganisations.organisationId, organisationId), eq(projectOrganisations.projectRole, projectRole)))
        .limit(1);
      if (found) return found.id;
      const [created] = await tx.insert(projectOrganisations).values({ projectId, organisationId, projectRole }).returning({ id: projectOrganisations.id });
      if (!created) throw new Error('Could not link organisation');
      return created.id;
    }
    const consultantOrg = await projectOrg(pleng, 'consultant');
    const contractorOrg = await projectOrg(builder, 'contractor');
    const clientProjectOrg = await projectOrg(clientOrg, 'client');

    const team = [
      { key: 'pm', name: 'Demo PM', org: pleng, role: 'project_manager', projectOrg: consultantOrg },
      { key: 'consultant', name: 'Demo Consultant', org: pleng, role: 'consultant', projectOrg: consultantOrg },
      // The Clerk of Works is the client's eyes and ears on site: they belong to the client's organisation and report to the PM.
      { key: 'cow', name: 'Demo Clerk of Works', org: clientOrg, role: 'clerk_of_works', projectOrg: clientProjectOrg },
      { key: 'contractor', name: 'Demo Contractor Rep', org: builder, role: 'contractor_representative', projectOrg: contractorOrg },
      { key: 'client', name: 'Demo Client Rep', org: clientOrg, role: 'client_representative', projectOrg: clientProjectOrg },
    ];
    for (const member of team) {
      const userId = await person(member.key, member.name, member.org);
      const [role] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.key, member.role));
      if (!role) throw new Error(`Role ${member.role} missing. Run pnpm db:seed first.`);
      await tx
        .insert(projectMembers)
        .values({ projectId, userId, roleId: role.id, projectOrganisationId: member.projectOrg })
        .onConflictDoNothing();
    }

    // The main consultant is ONE system-wide role that sees every project: not a member of any of them.
    const mainConsultantId = await person('mce', 'Demo Main Consultant', pleng);
    const [mainConsultantRole] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.key, 'main_consultant'));
    if (!mainConsultantRole) throw new Error('Role main_consultant missing. Run pnpm db:seed first.');
    await tx.insert(userSystemRoles).values({ userId: mainConsultantId, roleId: mainConsultantRole.id }).onConflictDoNothing();

    logger.info({ projectId, domain: DOMAIN }, 'Demo data ready');
  });
}

main()
  .catch((error: unknown) => {
    logger.error({ err: error }, 'demo seed failed');
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
