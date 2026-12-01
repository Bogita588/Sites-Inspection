import { and, eq, isNull, sql } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { hashPassword } from '../../features/auth/index.js';
import type { OrganisationType, ProjectOrganisationRole } from '../../shared/constants/database.js';
import { closeDatabase, db } from '../index.js';
import { roles, userSystemRoles } from '../schema/access-control.js';
import { organisations } from '../schema/organisations.js';
import { projectMembers, projectOrganisations, projects } from '../schema/projects.js';
import { users } from '../schema/users.js';

// LOCAL DEMO ONLY. Creates one demo project and one account per role, all with the same simple password, so the login screen's
// "Demo" buttons work. Refuses to run unless NODE_ENV is development and the database is on this machine.
//   pnpm db:seed          (roles and permissions first)
//   pnpm db:seed:demo

const DEMO_PASSWORD = '12345';
const BASE = 'bogitabrian';
const DOMAIN = 'gmail.com';
const address = (tag: string | null) => `${BASE}${tag ? `+${tag}` : ''}@${DOMAIN}`;

interface Org { key: string; name: string; type: OrganisationType }
const ORGS: Org[] = [
  { key: 'pleng', name: 'PLENG Limited (demo)', type: 'pleng' },
  { key: 'client', name: 'Demo Client Ltd', type: 'client' },
  { key: 'contractor', name: 'Demo Contractor Ltd', type: 'contractor' },
  { key: 'beneficiary', name: 'Demo Primary School', type: 'other' },
];

interface Person { tag: string | null; name: string; org: string; systemRole?: string; projectRole?: string; usualRoleKey?: string }
const PEOPLE: Person[] = [
  { tag: null, name: 'Demo ICT Administrator', org: 'pleng', systemRole: 'ict_admin' },
  { tag: 'lead', name: 'Demo Project Lead', org: 'pleng', systemRole: 'main_consultant' },
  { tag: 'pm', name: 'Demo Project Manager', org: 'pleng', projectRole: 'project_manager', usualRoleKey: 'project_manager' },
  { tag: 'consultant', name: 'Demo Consultant', org: 'pleng', projectRole: 'consultant', usualRoleKey: 'consultant' },
  { tag: 'clerk', name: 'Demo Clerk of Works', org: 'client', projectRole: 'clerk_of_works', usualRoleKey: 'clerk_of_works' },
  { tag: 'contractor', name: 'Demo Contractor', org: 'contractor', projectRole: 'contractor_representative', usualRoleKey: 'contractor_representative' },
  { tag: 'client', name: 'Demo Client', org: 'client', projectRole: 'client_representative', usualRoleKey: 'client_representative' },
  { tag: 'beneficiary', name: 'Demo Beneficiary', org: 'beneficiary', projectRole: 'beneficiary_representative', usualRoleKey: 'beneficiary_representative' },
];

const PROJECT_ORG_ROLE: Record<string, ProjectOrganisationRole> = { pleng: 'consultant', client: 'client', contractor: 'contractor', beneficiary: 'beneficiary' };

async function main(): Promise<void> {
  const host = new URL(env.DATABASE_URL).hostname;
  if (env.NODE_ENV !== 'development' || !['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error('The demo seed only runs in development against a local database.');
  }
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  await db.transaction(async (tx) => {
    const orgId = new Map<string, string>();
    for (const org of ORGS) {
      const [found] = await tx.select({ id: organisations.id }).from(organisations)
        .where(and(eq(sql`lower(${organisations.name})`, org.name.toLowerCase()), isNull(organisations.deletedAt))).limit(1);
      const id = found?.id ?? (await tx.insert(organisations).values({ name: org.name, type: org.type }).returning({ id: organisations.id }))[0]?.id;
      if (!id) throw new Error(`Could not create ${org.name}`);
      orgId.set(org.key, id);
    }

    const userId = new Map<string, string>();
    for (const person of PEOPLE) {
      const email = address(person.tag);
      const [found] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      let id = found?.id;
      if (id) {
        await tx.update(users).set({ passwordHash, status: 'active' }).where(eq(users.id, id));
      } else {
        id = (await tx.insert(users).values({
          organisationId: orgId.get(person.org)!, email, passwordHash, fullName: person.name, status: 'active', usualRoleKey: person.usualRoleKey ?? null,
        }).returning({ id: users.id }))[0]?.id;
      }
      if (!id) throw new Error(`Could not create ${email}`);
      userId.set(email, id);
      if (person.systemRole) {
        const [role] = await tx.select({ id: roles.id }).from(roles).where(and(eq(roles.key, person.systemRole), eq(roles.scope, 'system')));
        if (!role) throw new Error(`System role "${person.systemRole}" not found: run pnpm db:seed first`);
        await tx.insert(userSystemRoles).values({ userId: id, roleId: role.id }).onConflictDoNothing();
      }
    }

    let [project] = await tx.select({ id: projects.id }).from(projects).where(eq(projects.reference, 'DEMO-01')).limit(1);
    project ??= (await tx.insert(projects).values({
      reference: 'DEMO-01', name: 'Demo School Classroom Block', slug: 'demo-school-classroom-block', lifecyclePhase: 'in_progress', locationText: 'Nairobi',
      description: 'A demo project for trying every role.',
    }).returning({ id: projects.id }))[0];
    if (!project) throw new Error('Could not create the demo project');

    const placement = new Map<string, string>();
    for (const org of ORGS) {
      const projectRole = PROJECT_ORG_ROLE[org.key]!;
      const [found] = await tx.select({ id: projectOrganisations.id }).from(projectOrganisations)
        .where(and(eq(projectOrganisations.projectId, project.id), eq(projectOrganisations.organisationId, orgId.get(org.key)!), eq(projectOrganisations.projectRole, projectRole))).limit(1);
      const id = found?.id ?? (await tx.insert(projectOrganisations).values({ projectId: project.id, organisationId: orgId.get(org.key)!, projectRole }).returning({ id: projectOrganisations.id }))[0]?.id;
      if (!id) throw new Error('Could not place an organisation on the demo project');
      placement.set(org.key, id);
    }

    for (const person of PEOPLE) {
      if (!person.projectRole) continue;
      const id = userId.get(address(person.tag))!;
      const [already] = await tx.select({ id: projectMembers.id }).from(projectMembers)
        .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, id), eq(projectMembers.status, 'active'))).limit(1);
      if (already) continue;
      const [role] = await tx.select({ id: roles.id }).from(roles).where(and(eq(roles.key, person.projectRole), eq(roles.scope, 'project')));
      if (!role) throw new Error(`Project role "${person.projectRole}" not found: run pnpm db:seed first`);
      // The clerk of works sits under the client's organisation on the project.
      const under = person.projectRole === 'clerk_of_works' ? 'client' : person.org;
      await tx.insert(projectMembers).values({ projectId: project.id, userId: id, roleId: role.id, projectOrganisationId: placement.get(under)! });
    }
  });
  logger.info({ password: DEMO_PASSWORD, accounts: PEOPLE.map((p) => address(p.tag)) }, 'Demo accounts ready');
}

main()
  .catch((error: unknown) => {
    logger.error({ err: error }, 'Demo seed failed');
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
