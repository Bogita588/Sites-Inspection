import { and, asc, desc, eq, getTableColumns, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { disciplines } from '../../database/schema/disciplines.js';
import { organisationLogos, organisations } from '../../database/schema/organisations.js';
import { projectMembers, projectOrganisations, projects } from '../../database/schema/projects.js';
import { roles } from '../../database/schema/access-control.js';
import { users } from '../../database/schema/users.js';
import { instructionResponses, instructions, observations, siteVisits, suggestions } from '../../database/schema/site-operations.js';
import type { InstructionStatus, Visibility } from '../../shared/constants/database.js';

export type InstructionRow = typeof instructions.$inferSelect;
export type NewInstruction = typeof instructions.$inferInsert;

export async function insertInstruction(values: NewInstruction, executor: DbExecutor = db): Promise<InstructionRow> {
  const [row] = await executor.insert(instructions).values(values).returning();
  if (!row) throw new Error('Instruction insert returned no row');
  return row;
}

export async function findInstruction(projectId: string, id: string, executor: DbExecutor = db): Promise<InstructionRow | null> {
  const [row] = await executor
    .select()
    .from(instructions)
    .where(and(eq(instructions.id, id), eq(instructions.projectId, projectId), isNull(instructions.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listInstructions(
  projectId: string,
  scope: { visibilities: Visibility[]; includeDrafts: boolean; authorId?: string },
  filter: { status?: InstructionStatus | undefined; instructionType?: string | undefined; siteVisitId?: string | undefined },
  page: { limit: number; offset: number },
  executor: DbExecutor = db,
): Promise<InstructionRow[]> {
  if (scope.visibilities.length === 0) return [];
  return executor
    .select()
    .from(instructions)
    .where(
      and(
        eq(instructions.projectId, projectId),
        isNull(instructions.deletedAt),
        inArray(instructions.visibility, scope.visibilities),
        scope.includeDrafts ? undefined : or(ne(instructions.status, 'draft'), scope.authorId ? eq(instructions.createdBy, scope.authorId) : undefined),
        filter.status ? eq(instructions.status, filter.status) : undefined,
        filter.instructionType ? eq(instructions.instructionType, filter.instructionType) : undefined,
        filter.siteVisitId ? eq(instructions.siteVisitId, filter.siteVisitId) : undefined,
      ),
    )
    .orderBy(desc(instructions.createdAt), desc(instructions.id))
    .limit(page.limit)
    .offset(page.offset);
}

/** Amends an issued instruction: bumps the version and the amendment count. Null when the version is stale or it is a draft. */
export async function amendInstruction(
  projectId: string,
  id: string,
  expectedVersion: number,
  changes: Partial<NewInstruction>,
  executor: DbExecutor = db,
): Promise<InstructionRow | null> {
  const [row] = await executor
    .update(instructions)
    .set({ ...changes, updatedAt: new Date(), version: sql`${instructions.version} + 1`, amendmentCount: sql`${instructions.amendmentCount} + 1` })
    .where(and(eq(instructions.id, id), eq(instructions.projectId, projectId), eq(instructions.version, expectedVersion), ne(instructions.status, 'draft'), isNull(instructions.deletedAt)))
    .returning();
  return row ?? null;
}

/** Compare-and-set on status. Null means someone else moved it first. */
export async function transitionInstruction(
  projectId: string,
  id: string,
  from: InstructionStatus,
  to: InstructionStatus,
  changes: Partial<NewInstruction>,
  executor: DbExecutor = db,
): Promise<InstructionRow | null> {
  const [row] = await executor
    .update(instructions)
    .set({ ...changes, status: to, updatedAt: new Date(), version: sql`${instructions.version} + 1` })
    .where(
      and(
        eq(instructions.id, id),
        eq(instructions.projectId, projectId),
        eq(instructions.status, from),
        isNull(instructions.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}

/** Edits a draft. Null when it is no longer a draft or the version is stale. */
export async function updateDraft(
  projectId: string,
  id: string,
  expectedVersion: number,
  changes: Partial<NewInstruction>,
  executor: DbExecutor = db,
): Promise<InstructionRow | null> {
  const [row] = await executor
    .update(instructions)
    .set({ ...changes, updatedAt: new Date(), version: sql`${instructions.version} + 1` })
    .where(
      and(
        eq(instructions.id, id),
        eq(instructions.projectId, projectId),
        eq(instructions.status, 'draft'),
        eq(instructions.version, expectedVersion),
        isNull(instructions.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}

export async function siteVisitExists(projectId: string, id: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: siteVisits.id })
    .from(siteVisits)
    .where(and(eq(siteVisits.id, id), eq(siteVisits.projectId, projectId), isNull(siteVisits.deletedAt)))
    .limit(1);
  return Boolean(row);
}

/** The status of a suggestion in this project, or null when there is none. */
export async function suggestionStatus(projectId: string, id: string, executor: DbExecutor = db): Promise<string | null> {
  const [row] = await executor
    .select({ status: suggestions.status })
    .from(suggestions)
    .where(and(eq(suggestions.id, id), eq(suggestions.projectId, projectId), isNull(suggestions.deletedAt)))
    .limit(1);
  return row?.status ?? null;
}

export async function observationExists(projectId: string, id: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: observations.id })
    .from(observations)
    .where(and(eq(observations.id, id), eq(observations.projectId, projectId), isNull(observations.deletedAt)))
    .limit(1);
  return Boolean(row);
}

export async function projectOrganisationInProject(projectId: string, id: string, executor: DbExecutor = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: projectOrganisations.id })
    .from(projectOrganisations)
    .where(and(eq(projectOrganisations.id, id), eq(projectOrganisations.projectId, projectId), isNull(projectOrganisations.deletedAt)))
    .limit(1);
  return Boolean(row);
}

export async function findDisciplineByKey(key: string, executor: DbExecutor = db) {
  const [row] = await executor.select({ id: disciplines.id }).from(disciplines).where(eq(disciplines.key, key)).limit(1);
  return row ?? null;
}

export async function insertResponse(
  values: typeof instructionResponses.$inferInsert,
  executor: DbExecutor = db,
) {
  const [row] = await executor.insert(instructionResponses).values(values).returning();
  if (!row) throw new Error('Response insert returned no row');
  return row;
}

/** What the contractor last asked of the writer and nobody has answered: 'clarification_request', 'decline', or null when the ball is not with the writer. */
export async function openAsk(instructionId: string, executor: DbExecutor = db): Promise<'clarification_request' | 'decline' | null> {
  const [row] = await executor
    .select({ kind: instructionResponses.kind })
    .from(instructionResponses)
    .where(and(eq(instructionResponses.instructionId, instructionId), inArray(instructionResponses.kind, ['clarification_request', 'clarification_reply', 'decline'])))
    .orderBy(desc(instructionResponses.createdAt), desc(instructionResponses.id))
    .limit(1);
  return row && (row.kind === 'clarification_request' || row.kind === 'decline') ? row.kind : null;
}

/** For these instructions: the contractor's last question or decline that nobody has answered (its kind and words), keyed by instruction. */
export async function openAsks(instructionIds: string[], executor: DbExecutor = db): Promise<Map<string, { kind: 'clarification_request' | 'decline'; body: string }>> {
  const found = new Map<string, { kind: 'clarification_request' | 'decline'; body: string }>();
  if (instructionIds.length === 0) return found;
  const latest = await executor
    .selectDistinctOn([instructionResponses.instructionId], { instructionId: instructionResponses.instructionId, kind: instructionResponses.kind, body: instructionResponses.body })
    .from(instructionResponses)
    .where(and(inArray(instructionResponses.instructionId, instructionIds), inArray(instructionResponses.kind, ['clarification_request', 'clarification_reply', 'decline'])))
    .orderBy(instructionResponses.instructionId, desc(instructionResponses.createdAt), desc(instructionResponses.id));
  for (const row of latest) if (row.kind === 'clarification_request' || row.kind === 'decline') found.set(row.instructionId, { kind: row.kind, body: row.body });
  return found;
}

export async function listResponses(instructionId: string, executor: DbExecutor = db) {
  const recorder = alias(users, 'recorder');
  return executor
    .select({ ...getTableColumns(instructionResponses), recordedByName: recorder.fullName })
    .from(instructionResponses)
    .leftJoin(recorder, eq(recorder.id, instructionResponses.recordedBy))
    .where(eq(instructionResponses.instructionId, instructionId))
    .orderBy(asc(instructionResponses.createdAt), asc(instructionResponses.id));
}

/** How many records each visit has, among those the viewer may see. Records not tied to a visit are not counted. */
export async function countBySiteVisit(projectId: string, visibilities: Visibility[], filter: { includeDrafts: boolean; authorId?: string }, executor: DbExecutor = db): Promise<Record<string, number>> {
  if (visibilities.length === 0) return {};
  const rows = await executor
    .select({ siteVisitId: instructions.siteVisitId, total: sql<number>`count(*)::int` })
    .from(instructions)
    .where(
      and(
        eq(instructions.projectId, projectId),
        isNull(instructions.deletedAt),
        isNotNull(instructions.siteVisitId),
        inArray(instructions.visibility, visibilities),
        filter.includeDrafts ? undefined : or(ne(instructions.status, 'draft'), filter.authorId ? eq(instructions.createdBy, filter.authorId) : undefined),
      ),
    )
    .groupBy(instructions.siteVisitId);
  return Object.fromEntries(rows.map((row) => [row.siteVisitId as string, row.total]));
}


export interface SheetParty { name: string; logo: { contentType: string; data: Buffer } | null }

/** Everything the printed form shows besides the instruction itself. */
export async function sheetContext(projectId: string, instruction: InstructionRow, executor: DbExecutor = db) {
  const [project] = await executor.select({ name: projects.name, reference: projects.reference, beneficiary: projects.beneficiary }).from(projects).where(eq(projects.id, projectId)).limit(1);
  const organisationRows = await executor
    .select({ id: projectOrganisations.id, role: projectOrganisations.projectRole, name: organisations.name, type: organisations.type, logoType: organisationLogos.contentType, logoData: organisationLogos.data })
    .from(projectOrganisations)
    .innerJoin(organisations, eq(organisations.id, projectOrganisations.organisationId))
    .leftJoin(organisationLogos, eq(organisationLogos.organisationId, organisations.id))
    .where(and(eq(projectOrganisations.projectId, projectId), isNull(projectOrganisations.deletedAt)))
    .orderBy(asc(projectOrganisations.createdAt));
  const party = (row: (typeof organisationRows)[number] | undefined): SheetParty | null =>
    row ? { name: row.name, logo: row.logoType && row.logoData ? { contentType: row.logoType, data: row.logoData } : null } : null;
  const client = party(organisationRows.find((row) => row.role === 'client'));
  const consultant = party(organisationRows.find((row) => row.role === 'consultant' && row.type === 'pleng') ?? organisationRows.find((row) => row.role === 'consultant'));
  const contractor = party(organisationRows.find((row) => row.id === instruction.assignedProjectOrganisationId) ?? organisationRows.find((row) => row.role === 'contractor'));

  const [manager] = await executor
    .select({ name: users.fullName })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), eq(roles.key, 'project_manager'), isNull(projectMembers.deletedAt)))
    .orderBy(asc(projectMembers.createdAt))
    .limit(1);
  const [issuer] = await executor.select({ name: users.fullName }).from(users).where(eq(users.id, instruction.issuedBy ?? instruction.createdBy)).limit(1);

  const [visit] = instruction.siteVisitId ? await executor.select({ reference: siteVisits.reference }).from(siteVisits).where(eq(siteVisits.id, instruction.siteVisitId)).limit(1) : [];
  const [observation] = instruction.observationId ? await executor.select({ reference: observations.reference }).from(observations).where(eq(observations.id, instruction.observationId)).limit(1) : [];
  const [suggestion] = instruction.suggestionId ? await executor.select({ reference: suggestions.reference }).from(suggestions).where(eq(suggestions.id, instruction.suggestionId)).limit(1) : [];
  const [earlier] = instruction.followsInstructionId ? await executor.select({ reference: instructions.reference }).from(instructions).where(eq(instructions.id, instruction.followsInstructionId)).limit(1) : [];

  return {
    project: project ?? { name: '', reference: '', beneficiary: null },
    client,
    consultant,
    contractor,
    managerName: manager?.name ?? null,
    issuerName: issuer?.name ?? null,
    references: [
      ...(visit ? [`Site inspection ${visit.reference}`] : []),
      ...(observation ? [`Observation ${observation.reference}`] : []),
      ...(suggestion ? [`Client suggestion ${suggestion.reference}`] : []),
      ...(earlier ? [`Follows instruction ${earlier.reference}`] : []),
    ],
  };
}

/** The names a printed history needs: people by id, and the organisations of a project by their place on the project. */
export async function historyNames(projectId: string, userIds: string[], executor: DbExecutor = db) {
  const people = userIds.length > 0 ? await executor.select({ id: users.id, name: users.fullName }).from(users).where(inArray(users.id, userIds)) : [];
  const organisationRows = await executor
    .select({ id: projectOrganisations.id, name: organisations.name })
    .from(projectOrganisations)
    .innerJoin(organisations, eq(organisations.id, projectOrganisations.organisationId))
    .where(eq(projectOrganisations.projectId, projectId));
  return {
    users: new Map(people.map((row) => [row.id, row.name])),
    organisations: new Map(organisationRows.map((row) => [row.id, row.name])),
  };
}

/** The live instructions of one inspection that are in one of these statuses, oldest first. */
export async function listVisitInstructions(projectId: string, siteVisitId: string, statuses: InstructionStatus[], executor: DbExecutor = db): Promise<{ id: string; reference: string; title: string }[]> {
  return executor
    .select({ id: instructions.id, reference: instructions.reference, title: instructions.title })
    .from(instructions)
    .where(and(eq(instructions.projectId, projectId), eq(instructions.siteVisitId, siteVisitId), isNull(instructions.deletedAt), inArray(instructions.status, statuses)))
    .orderBy(asc(instructions.createdAt), asc(instructions.id));
}

/**
 * Records that an issued instruction has reached a contractor representative's screen, the first time only. It does not touch the
 * instruction's version or its updated time: reading is not a change, and it must never make anyone's page reload.
 */
export async function markContractorFirstSeen(ids: string[], userId: string, at: Date, executor: DbExecutor = db): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await executor
    .update(instructions)
    .set({ contractorFirstSeenAt: at, contractorFirstSeenBy: userId })
    .where(and(inArray(instructions.id, ids), isNull(instructions.contractorFirstSeenAt), ne(instructions.status, 'draft')))
    .returning({ id: instructions.id });
  return rows.map((row) => row.id);
}

/** At the closing meeting: every issued instruction of the inspection counts as received by a contractor representative who was present. */
export async function markVisitReceived(projectId: string, siteVisitId: string, userId: string, at: Date, executor: DbExecutor = db): Promise<number> {
  const rows = await executor
    .update(instructions)
    .set({ contractorFirstSeenAt: at, contractorFirstSeenBy: userId })
    .where(and(eq(instructions.projectId, projectId), eq(instructions.siteVisitId, siteVisitId), isNull(instructions.contractorFirstSeenAt), isNull(instructions.deletedAt), ne(instructions.status, 'draft')))
    .returning({ id: instructions.id });
  return rows.length;
}
