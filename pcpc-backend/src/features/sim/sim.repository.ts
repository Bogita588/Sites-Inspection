import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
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

/**
 * A short fingerprint of everything on an inspection's page: the inspection itself, its observations, instructions, suggestions, follow-up
 * lines, replies to its instructions and every file on any of them. It changes whenever any of them is added, changed or taken away, whoever
 * did it, so a page that holds an older fingerprint knows it is out of date. Nothing is stored: it is worked out from the records, so no
 * write path can forget to update it.
 */
export async function pageFingerprint(projectId: string, siteVisitId: string): Promise<string> {
  const result = await db.execute(sql`
    WITH o AS (SELECT id, updated_at FROM observations WHERE project_id = ${projectId} AND site_visit_id = ${siteVisitId}),
         i AS (SELECT id, updated_at FROM instructions WHERE project_id = ${projectId} AND site_visit_id = ${siteVisitId}),
         s AS (SELECT id, updated_at FROM suggestions WHERE project_id = ${projectId} AND site_visit_id = ${siteVisitId}),
         f AS (SELECT updated_at FROM visit_followup_lines WHERE project_id = ${projectId} AND site_visit_id = ${siteVisitId}),
         r AS (SELECT created_at AS updated_at FROM instruction_responses WHERE instruction_id IN (SELECT id FROM i)),
         p AS (SELECT updated_at FROM instruction_replies WHERE instruction_id IN (SELECT id FROM i)),
         a AS (
           SELECT updated_at FROM attachments
           WHERE project_id = ${projectId}
             AND (entity_id = ${siteVisitId} OR entity_id IN (SELECT id FROM o) OR entity_id IN (SELECT id FROM i) OR entity_id IN (SELECT id FROM s))
         )
    SELECT concat_ws('|',
      (SELECT version::text || ':' || status FROM site_visits WHERE id = ${siteVisitId} AND project_id = ${projectId}),
      (SELECT count(*)::text || ':' || coalesce(max(updated_at)::text, '') FROM o),
      (SELECT count(*)::text || ':' || coalesce(max(updated_at)::text, '') FROM i),
      (SELECT count(*)::text || ':' || coalesce(max(updated_at)::text, '') FROM s),
      (SELECT count(*)::text || ':' || coalesce(max(updated_at)::text, '') FROM f),
      (SELECT count(*)::text || ':' || coalesce(max(updated_at)::text, '') FROM r),
      (SELECT count(*)::text || ':' || coalesce(max(updated_at)::text, '') FROM p),
      (SELECT count(*)::text || ':' || coalesce(max(updated_at)::text, '') FROM a)
    ) AS fingerprint`);
  return String((result.rows[0] as { fingerprint: string }).fingerprint);
}
