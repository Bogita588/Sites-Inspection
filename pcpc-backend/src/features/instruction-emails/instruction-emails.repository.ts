import { and, asc, desc, eq, inArray, isNull, lt, notInArray, sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import { instructionEmails } from '../../database/schema/access-links.js';
import { roles } from '../../database/schema/access-control.js';
import { projectMembers, projects } from '../../database/schema/projects.js';
import { instructions } from '../../database/schema/site-operations.js';
import { users } from '../../database/schema/users.js';

export type EmailRow = typeof instructionEmails.$inferSelect;

const CLOSED = ['draft', 'withdrawn', 'completed'];
/** The PLENG people on a project's team, who are copied on what is sent to a contact. */
const TEAM_ROLES = ['project_manager', 'consultant', 'clerk_of_works'];

export interface InstructionFacts {
  id: string;
  projectId: string;
  reference: string;
  title: string;
  dueDate: string | null;
  status: string;
  assignedProjectOrganisationId: string | null;
  followsInstructionId: string | null;
  createdBy: string;
  issuedBy: string | null;
  projectName: string;
  projectReference: string;
}

export async function findInstruction(projectId: string, instructionId: string, executor: DbExecutor = db): Promise<InstructionFacts | null> {
  const [row] = await executor
    .select({
      id: instructions.id,
      projectId: instructions.projectId,
      reference: instructions.reference,
      title: instructions.title,
      dueDate: instructions.dueDate,
      status: instructions.status,
      assignedProjectOrganisationId: instructions.assignedProjectOrganisationId,
      followsInstructionId: instructions.followsInstructionId,
      createdBy: instructions.createdBy,
      issuedBy: instructions.issuedBy,
      projectName: projects.name,
      projectReference: projects.reference,
    })
    .from(instructions)
    .innerJoin(projects, eq(projects.id, instructions.projectId))
    .where(and(eq(instructions.id, instructionId), eq(instructions.projectId, projectId), isNull(instructions.deletedAt)))
    .limit(1);
  return row ?? null;
}

export const PARTIES = ['contractor', 'client', 'beneficiary'] as const;
export type Party = (typeof PARTIES)[number];
const PARTY_ROLE: Record<string, Party> = { contractor_representative: 'contractor', client_representative: 'client', beneficiary_representative: 'beneficiary' };

export interface Contact {
  userId: string;
  fullName: string;
  email: string;
  party: Party;
  /** Receives their own email and link, or is only copied on a colleague's. */
  mode: 'receives' | 'copy_only';
  /** The organisation they sit in on this project: a copy-only person is copied only on emails to people of the same one. */
  projectOrganisationId: string;
}

/**
 * The outside representatives of a project who can be told about an instruction: the contractor's (the assigned organisation's when the
 * instruction names one, otherwise all of them), and the client's and the beneficiary's. Each person appears once.
 */
export async function emailContacts(projectId: string, assignedProjectOrganisationId: string | null, executor: DbExecutor = db): Promise<Contact[]> {
  const rows = await executor
    .select({
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      roleKey: roles.key,
      mode: projectMembers.emailDelivery,
      projectOrganisationId: projectMembers.projectOrganisationId,
    })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        eq(projectMembers.status, 'active'),
        isNull(projectMembers.deletedAt),
        inArray(roles.key, Object.keys(PARTY_ROLE)),
        notInArray(users.status, ['disabled']),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(asc(users.fullName));
  const seen = new Set<string>();
  const out: Contact[] = [];
  for (const row of rows) {
    const party = PARTY_ROLE[row.roleKey]!;
    if (party === 'contractor' && assignedProjectOrganisationId && row.projectOrganisationId !== assignedProjectOrganisationId) continue;
    if (seen.has(row.userId)) continue;
    seen.add(row.userId);
    out.push({ userId: row.userId, fullName: row.fullName, email: row.email, party, mode: row.mode === 'copy_only' ? 'copy_only' : 'receives', projectOrganisationId: row.projectOrganisationId });
  }
  return out;
}

/** The email addresses of the PLENG people on the project's team (not the sender), who are copied. */
export async function teamToCopy(projectId: string, exceptUserId: string, executor: DbExecutor = db): Promise<string[]> {
  const rows = await executor
    .selectDistinct({ email: users.email })
    .from(projectMembers)
    .innerJoin(roles, eq(roles.id, projectMembers.roleId))
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.status, 'active'), isNull(projectMembers.deletedAt), inArray(roles.key, TEAM_ROLES), eq(users.status, 'active'), isNull(users.deletedAt), sql`${users.id} <> ${exceptUserId}`));
  return rows.map((row) => row.email);
}

export async function issuerProfile(userId: string, executor: DbExecutor = db): Promise<{ fullName: string; jobTitle: string | null }> {
  const [row] = await executor.select({ fullName: users.fullName, jobTitle: users.jobTitle }).from(users).where(eq(users.id, userId)).limit(1);
  return row ?? { fullName: 'PLENG', jobTitle: null };
}

/** The emails prepared for a contact that nobody has confirmed as sent and a newer one has not replaced. */
export async function waitingFor(instructionId: string, userId: string, executor: DbExecutor = db): Promise<EmailRow[]> {
  return executor
    .select()
    .from(instructionEmails)
    .where(and(eq(instructionEmails.instructionId, instructionId), eq(instructionEmails.recipientUserId, userId), isNull(instructionEmails.confirmedAt), isNull(instructionEmails.supersededAt)));
}

export async function supersede(ids: string[], at: Date, executor: DbExecutor = db): Promise<void> {
  if (ids.length === 0) return;
  await executor.update(instructionEmails).set({ supersededAt: at }).where(inArray(instructionEmails.id, ids));
}

export async function insertEmail(values: typeof instructionEmails.$inferInsert, executor: DbExecutor = db): Promise<EmailRow> {
  const [row] = await executor.insert(instructionEmails).values(values).returning();
  if (!row) throw new Error('Email insert returned no row');
  return row;
}

export async function findEmail(projectId: string, instructionId: string, id: string, executor: DbExecutor = db): Promise<EmailRow | null> {
  const [row] = await executor
    .select()
    .from(instructionEmails)
    .where(and(eq(instructionEmails.id, id), eq(instructionEmails.instructionId, instructionId), eq(instructionEmails.projectId, projectId), isNull(instructionEmails.supersededAt)))
    .limit(1);
  return row ?? null;
}

export async function markOpened(id: string, at: Date, executor: DbExecutor = db): Promise<void> {
  await executor
    .update(instructionEmails)
    .set({ openedAt: at, method: sql`coalesce(${instructionEmails.method}, 'mail_app')` })
    .where(and(eq(instructionEmails.id, id), isNull(instructionEmails.confirmedAt)));
}

export async function markConfirmed(id: string, by: string, method: 'mail_app' | 'platform', at: Date, executor: DbExecutor = db): Promise<boolean> {
  const rows = await executor
    .update(instructionEmails)
    .set({ confirmedAt: at, confirmedBy: by, method: sql`coalesce(${instructionEmails.method}, ${method})`.mapWith(String) })
    .where(and(eq(instructionEmails.id, id), isNull(instructionEmails.confirmedAt)))
    .returning({ id: instructionEmails.id });
  return rows.length === 1;
}

export async function setLink(id: string, linkId: string, executor: DbExecutor = db): Promise<void> {
  await executor.update(instructionEmails).set({ linkId }).where(eq(instructionEmails.id, id));
}

export async function setMethod(id: string, method: 'mail_app' | 'platform', executor: DbExecutor = db): Promise<void> {
  await executor.update(instructionEmails).set({ method }).where(eq(instructionEmails.id, id));
}

export async function findLinkId(id: string, executor: DbExecutor = db): Promise<string | null> {
  const [row] = await executor.select({ linkId: instructionEmails.linkId }).from(instructionEmails).where(eq(instructionEmails.id, id)).limit(1);
  return row?.linkId ?? null;
}

export interface EmailStatusRow extends EmailRow {
  confirmedByName: string | null;
}

/** The newest email for each contact that has not been replaced: what the panel shows. */
export async function latestForInstruction(instructionId: string, executor: DbExecutor = db): Promise<EmailStatusRow[]> {
  const rows = await executor
    .select({ email: instructionEmails, confirmedByName: sql<string | null>`(SELECT u.full_name FROM users u WHERE u.id = ${instructionEmails.confirmedBy})` })
    .from(instructionEmails)
    .where(and(eq(instructionEmails.instructionId, instructionId), isNull(instructionEmails.supersededAt)))
    .orderBy(desc(instructionEmails.preparedAt));
  const seen = new Set<string>();
  const out: EmailStatusRow[] = [];
  for (const row of rows) {
    if (seen.has(row.email.recipientUserId)) continue;
    seen.add(row.email.recipientUserId);
    out.push({ ...row.email, confirmedByName: row.confirmedByName });
  }
  return out;
}

export interface DueReminder {
  id: string;
  projectId: string;
  instructionId: string;
  preparedBy: string;
  contactName: string;
  reference: string;
  title: string;
}

/** Emails prepared more than a day ago that nobody confirmed, on instructions that are still open, not yet chased. */
export async function dueReminders(before: Date, executor: DbExecutor = db): Promise<DueReminder[]> {
  return executor
    .select({
      id: instructionEmails.id,
      projectId: instructionEmails.projectId,
      instructionId: instructionEmails.instructionId,
      preparedBy: instructionEmails.preparedBy,
      contactName: users.fullName,
      reference: instructions.reference,
      title: instructions.title,
    })
    .from(instructionEmails)
    .innerJoin(users, eq(users.id, instructionEmails.recipientUserId))
    .innerJoin(instructions, eq(instructions.id, instructionEmails.instructionId))
    .where(
      and(
        isNull(instructionEmails.confirmedAt),
        isNull(instructionEmails.supersededAt),
        isNull(instructionEmails.reminderSentAt),
        lt(instructionEmails.preparedAt, before),
        notInArray(instructions.status, CLOSED),
        isNull(instructions.deletedAt),
      ),
    );
}

export async function markReminded(ids: string[], at: Date, executor: DbExecutor = db): Promise<void> {
  if (ids.length === 0) return;
  await executor.update(instructionEmails).set({ reminderSentAt: at }).where(inArray(instructionEmails.id, ids));
}
