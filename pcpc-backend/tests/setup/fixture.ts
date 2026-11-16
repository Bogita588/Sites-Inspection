// Test-only: a project with one person in every role, built through the real API.
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { expect } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/database/index.js';
import { roles, userSystemRoles } from '../../src/database/schema/access-control.js';
import { organisations } from '../../src/database/schema/organisations.js';
import { users } from '../../src/database/schema/users.js';
import { seedReferenceData } from '../../src/database/seeds/seed.js';
import { withTransaction } from '../../src/database/transaction.js';
import { hashPassword } from '../../src/features/auth/index.js';
import { resetDatabase } from './db.js';

export const PASSWORD = 'correct-horse-battery';
export const CSRF = { 'x-csrf-protection': '1' };
export type Cookies = string[];

export interface Fixture {
  app: ReturnType<typeof createApp>;
  projectId: string;
  ids: Record<string, string>;
  jar: Record<string, Cookies>;
  post: (who: string, path: string, body?: object) => request.Test;
  patch: (who: string, path: string, body?: object) => request.Test;
  get: (who: string, path: string) => request.Test;
  del: (who: string, path: string) => request.Test;
}

function cookiesFrom(response: request.Response): Cookies {
  const header = response.headers['set-cookie'] as string[] | string | undefined;
  const list = Array.isArray(header) ? header : header ? [header] : [];
  return list.map((cookie) => cookie.split(';')[0] ?? '').filter(Boolean);
}

/** Roles: ict, pm, consultant, mce, cow (PLENG), contractor, client. Everyone is a member of one project. */
export async function buildFixture(): Promise<Fixture> {
  await withTransaction((tx) => seedReferenceData(tx));
  await resetDatabase();
  const app = createApp();
  const ids: Record<string, string> = {};
  const jar: Record<string, Cookies> = {};

  const insertOrg = async (name: string, type: 'pleng' | 'contractor' | 'client') => {
    const [row] = await db.insert(organisations).values({ name, type }).returning({ id: organisations.id });
    return row!.id;
  };
  const pleng = await insertOrg('PLENG', 'pleng');
  const builder = await insertOrg('BuildCo', 'contractor');
  const clientOrg = await insertOrg('ClientCo', 'client');

  const passwordHash = await hashPassword(PASSWORD);
  const people = [['ict', pleng], ['pm', pleng], ['consultant', pleng], ['mce', pleng], ['cow', pleng], ['contractor', builder], ['client', clientOrg]] as const;
  for (const [key, organisationId] of people) {
    const [row] = await db
      .insert(users)
      .values({ organisationId, email: `${key}@test.local`, passwordHash, fullName: key, status: 'active' })
      .returning({ id: users.id });
    ids[key] = row!.id;
    const login = await request(app).post('/api/v1/auth/login').set(CSRF).send({ email: `${key}@test.local`, password: PASSWORD });
    expect(login.status, `login ${key}`).toBe(200);
    jar[key] = cookiesFrom(login);
  }
  const [ictRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.key, 'ict_admin'));
  await db.insert(userSystemRoles).values({ userId: ids['ict']!, roleId: ictRole!.id });
  // 'mce' is the main consultant: ONE system-wide role that sees every project, not a member of any of them.
  const [mainConsultantRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.key, 'main_consultant'));
  await db.insert(userSystemRoles).values({ userId: ids['mce']!, roleId: mainConsultantRole!.id });

  const post = (who: string, path: string, body: object = {}) => request(app).post(`/api/v1${path}`).set(CSRF).set('Cookie', jar[who]!).send(body);
  const patch = (who: string, path: string, body: object = {}) => request(app).patch(`/api/v1${path}`).set(CSRF).set('Cookie', jar[who]!).send(body);
  const get = (who: string, path: string) => request(app).get(`/api/v1${path}`).set('Cookie', jar[who]!);
  const del = (who: string, path: string) => request(app).delete(`/api/v1${path}`).set(CSRF).set('Cookie', jar[who]!);

  const created = await post('ict', '/projects', { reference: 'PRJ-T-001', name: 'Test Project', lifecyclePhase: 'implementation' });
  expect(created.status).toBe(201);
  const projectId = created.body.data.id as string;

  const linkOrg = async (organisationId: string, projectRole: string) => {
    const response = await post('ict', `/projects/${projectId}/organisations`, { organisationId, projectRole });
    expect(response.status).toBe(201);
    return response.body.data.id as string;
  };
  const consultantOrg = await linkOrg(pleng, 'consultant');
  const contractorOrg = await linkOrg(builder, 'contractor');
  const clientProjectOrg = await linkOrg(clientOrg, 'client');
  ids['contractorOrg'] = contractorOrg;

  const members: [string, string, string][] = [
    ['pm', 'project_manager', consultantOrg],
    ['consultant', 'consultant', consultantOrg],
    // The clerk of works works for PLENG, and is the client's eyes on site: they are placed under the CLIENT's organisation on the
    // project, so they see what the client sees, and they report to the project manager.
    ['cow', 'clerk_of_works', clientProjectOrg],
    ['contractor', 'contractor_representative', contractorOrg],
    ['client', 'client_representative', clientProjectOrg],
  ];
  for (const [key, roleKey, projectOrganisationId] of members) {
    const response = await post('ict', `/projects/${projectId}/members`, { userId: ids[key], roleKey, projectOrganisationId });
    expect(response.status, `add ${key}`).toBe(201);
  }
  return { app, projectId, ids, jar, post, patch, get, del };
}
