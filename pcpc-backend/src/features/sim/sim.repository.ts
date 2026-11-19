import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../../database/index.js';
import { disciplines } from '../../database/schema/disciplines.js';
import { organisationLogos, organisations } from '../../database/schema/organisations.js';
import { projectOrganisations, projects } from '../../database/schema/projects.js';
import { users } from '../../database/schema/users.js';

export interface PartyForPrint {
  name: string;
  logo: { contentType: string; data: Buffer } | null;
}

/** What a printed page of the manual needs besides the records: the project, its client and consultant with their logos, and the names behind the ids. */
export async function printContext(projectId: string, userIds: string[], disciplineIds: string[]) {
  const [project] = await db.select({ name: projects.name, reference: projects.reference, beneficiary: projects.beneficiary }).from(projects).where(eq(projects.id, projectId)).limit(1);
  const organisationRows = await db
    .select({ id: projectOrganisations.id, role: projectOrganisations.projectRole, name: organisations.name, type: organisations.type, logoType: organisationLogos.contentType, logoData: organisationLogos.data })
    .from(projectOrganisations)
    .innerJoin(organisations, eq(organisations.id, projectOrganisations.organisationId))
    .leftJoin(organisationLogos, eq(organisationLogos.organisationId, organisations.id))
    .where(and(eq(projectOrganisations.projectId, projectId), isNull(projectOrganisations.deletedAt)))
    .orderBy(asc(projectOrganisations.createdAt));
  const party = (row: (typeof organisationRows)[number] | undefined): PartyForPrint | null =>
    row ? { name: row.name, logo: row.logoType && row.logoData ? { contentType: row.logoType, data: row.logoData } : null } : null;
  const [people, subjects] = await Promise.all([
    userIds.length > 0 ? db.select({ id: users.id, name: users.fullName }).from(users).where(inArray(users.id, userIds)) : [],
    disciplineIds.length > 0 ? db.select({ id: disciplines.id, name: disciplines.name }).from(disciplines).where(inArray(disciplines.id, disciplineIds)) : [],
  ]);
  return {
    project: project ?? { name: '', reference: '', beneficiary: null },
    client: party(organisationRows.find((row) => row.role === 'client')),
    consultant: party(organisationRows.find((row) => row.role === 'consultant' && row.type === 'pleng') ?? organisationRows.find((row) => row.role === 'consultant')),
    users: new Map(people.map((row) => [row.id, row.name])),
    disciplines: new Map(subjects.map((row) => [row.id, row.name])),
    organisations: new Map(organisationRows.map((row) => [row.id, row.name])),
  };
}
