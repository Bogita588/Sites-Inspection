import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';

import { and, eq, isNull, sql } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { hashPassword } from '../../features/auth/index.js';
import { slugify } from '../../shared/utils/slug.js';
import type { OrganisationType, ProjectOrganisationRole } from '../../shared/constants/database.js';
import { closeDatabase, db } from '../index.js';
import { roles } from '../schema/access-control.js';
import { organisations } from '../schema/organisations.js';
import { projectMembers, projectOrganisations, projects } from '../schema/projects.js';
import { users } from '../schema/users.js';

// Imports clerks of works for projects: one account per clerk with the provided password,
// each placed on their project as clerk of works under that project's client organisation.
//
// Safety:
// - By default, this only runs in development against a local database.
// - To run against a non-development DB (e.g. the VPS), you must explicitly opt in.
//
// Usage (from pcpc-backend/):
//   set COW_IMPORT_PASSWORD=...        # required
//   set COW_IMPORT_FILE=...            # optional, defaults to src/database/scripts/clerks-of-works.json
//   set COW_IMPORT_ALLOW_NON_DEV=true  # required for production/VPS
//   set COW_IMPORT_CONFIRM=I_UNDERSTAND
//   pnpm cow:import
const PLENG_ORGANISATION_NAME = 'PLENG';

interface ClerkRow {
  name: string;
  email: string;
  project: string;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function parseClerks(value: unknown): ClerkRow[] {
  if (!Array.isArray(value)) throw new Error('Clerks file must be a JSON array');
  return value.map((row, index) => {
    if (!row || typeof row !== 'object') throw new Error(`Row ${index + 1} must be an object`);
    const record = row as Record<string, unknown>;
    const name = record['name'];
    const email = record['email'];
    const project = record['project'];
    if (typeof name !== 'string' || !name.trim()) throw new Error(`Row ${index + 1} has an invalid name`);
    if (typeof email !== 'string' || !email.trim()) throw new Error(`Row ${index + 1} has an invalid email`);
    if (typeof project !== 'string' || !project.trim()) throw new Error(`Row ${index + 1} has an invalid project`);
    return { name: name.trim(), email: email.trim(), project: project.trim() };
  });
}

async function readClerks(): Promise<ClerkRow[]> {
  const defaultFile = resolve(process.cwd(), 'src/database/scripts/clerks-of-works.json');
  const fromEnv = process.env['COW_IMPORT_FILE']?.trim();
  const filePath = fromEnv
    ? (isAbsolute(fromEnv) ? fromEnv : resolve(process.cwd(), fromEnv))
    : defaultFile;

  const raw = await readFile(filePath, 'utf8');
  return parseClerks(JSON.parse(raw) as unknown);
}

async function nextReference(tx: Tx): Promise<string> {
  const prefix = 'PRJ';
  const rows = await tx
    .select({ next: sql<number>`coalesce(max(cast(substr(${projects.reference}, 4) as int)), 0) + 1` })
    .from(projects);
  const nextValue = rows[0]?.next ?? 1;
  const number = String(nextValue).padStart(4, '0');
  return `${prefix}${number}`;
}

async function freeSlug(name: string, tx: Tx): Promise<string> {
  const base = slugify(name);
  for (let n = 1; ; n += 1) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    const [taken] = await tx.select({ id: projects.id }).from(projects).where(eq(projects.slug, candidate)).limit(1);
    if (!taken) return candidate;
  }
}

function assertImportAllowed(host: string): void {
  const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(host);
  if (env.NODE_ENV === 'development' && isLocalHost) return;

  const allow = process.env['COW_IMPORT_ALLOW_NON_DEV'] === 'true';
  const confirm = process.env['COW_IMPORT_CONFIRM'] === 'I_UNDERSTAND';
  if (!allow || !confirm) {
    throw new Error(
      `Refusing to run clerk import against ${env.NODE_ENV} DB (${host}). ` +
        `To proceed, set COW_IMPORT_ALLOW_NON_DEV=true and COW_IMPORT_CONFIRM=I_UNDERSTAND.`,
    );
  }
}

async function main(): Promise<void> {
  const host = new URL(env.DATABASE_URL).hostname;
  assertImportAllowed(host);

  const importPassword = process.env['COW_IMPORT_PASSWORD']?.trim();
  if (!importPassword) {
    throw new Error('Set COW_IMPORT_PASSWORD before running this script.');
  }

  const clerks = await readClerks();
  if (clerks.length === 0) {
    logger.warn('No clerks found in import file; nothing to do');
    return;
  }

  const passwordHash = await hashPassword(importPassword);

  await db.transaction(async (tx) => {
    const [pleng] = await tx
      .select({ id: organisations.id })
      .from(organisations)
      .where(and(eq(organisations.name, PLENG_ORGANISATION_NAME), isNull(organisations.deletedAt)))
      .limit(1);
    if (!pleng) throw new Error(`No organisation named "${PLENG_ORGANISATION_NAME}"`);

    const [clerkRole] = await tx
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.key, 'clerk_of_works'), eq(roles.scope, 'project')));
    if (!clerkRole) throw new Error('Project role "clerk_of_works" not found: run pnpm db:seed first');

    for (const row of clerks) {
      const clientName = `${row.project} (client)`;
      let [client] = await tx
        .select({ id: organisations.id })
        .from(organisations)
        .where(and(eq(sql`lower(${organisations.name})`, clientName.toLowerCase()), isNull(organisations.deletedAt)))
        .limit(1);
      client ??= (
        await tx
          .insert(organisations)
          .values({ name: clientName, type: 'client' as OrganisationType })
          .returning({ id: organisations.id })
      )[0];
      if (!client) throw new Error(`Could not create the client of ${row.project}`);

      let [project] = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(sql`lower(${projects.name})`, row.project.toLowerCase()), isNull(projects.deletedAt)))
        .limit(1);
      if (!project) {
        project = (
          await tx
            .insert(projects)
            .values({
              reference: await nextReference(tx),
              name: row.project,
              slug: await freeSlug(row.project, tx),
              lifecyclePhase: 'in_progress',
            })
            .returning({ id: projects.id })
        )[0];
        logger.info({ project: row.project }, 'Project created');
      }
      if (!project) throw new Error(`Could not create ${row.project}`);

      let [placement] = await tx
        .select({ id: projectOrganisations.id })
        .from(projectOrganisations)
        .where(
          and(
            eq(projectOrganisations.projectId, project.id),
            eq(projectOrganisations.organisationId, client.id),
            eq(projectOrganisations.projectRole, 'client' as ProjectOrganisationRole),
          ),
        )
        .limit(1);
      placement ??= (
        await tx
          .insert(projectOrganisations)
          .values({ projectId: project.id, organisationId: client.id, projectRole: 'client' })
          .returning({ id: projectOrganisations.id })
      )[0];
      if (!placement) throw new Error(`Could not place the client of ${row.project}`);

      let [user] = await tx.select({ id: users.id }).from(users).where(eq(users.email, row.email)).limit(1);
      if (user) {
        await tx
          .update(users)
          .set({ passwordHash, status: 'active', fullName: row.name, usualRoleKey: 'clerk_of_works' })
          .where(eq(users.id, user.id));
      } else {
        user = (
          await tx
            .insert(users)
            .values({
              organisationId: pleng.id,
              email: row.email,
              passwordHash,
              fullName: row.name,
              status: 'active',
              usualRoleKey: 'clerk_of_works',
            })
            .returning({ id: users.id })
        )[0];
      }
      if (!user) throw new Error(`Could not create ${row.email}`);

      const [member] = await tx
        .select({ id: projectMembers.id })
        .from(projectMembers)
        .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, user.id), eq(projectMembers.status, 'active')))
        .limit(1);
      if (!member) {
        await tx.insert(projectMembers).values({
          projectId: project.id,
          userId: user.id,
          roleId: clerkRole.id,
          projectOrganisationId: placement.id,
        });
      }
      logger.info({ email: row.email, project: row.project }, 'Clerk of works placed');
    }
  });

  logger.info({ clerks: clerks.length }, 'Clerks of works import ready');
}

main()
  .catch((error: unknown) => {
    logger.error({ err: error }, 'Clerk import failed');
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());