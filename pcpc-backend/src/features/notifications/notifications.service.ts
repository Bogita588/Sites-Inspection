import type { Tx } from '../../database/transaction.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { projectHasClerkOfWorks } from '../projects/index.js';
import { isEmailEnabled } from '../settings/index.js';
import * as repo from './notifications.repository.js';
import { CATEGORY_LABELS, EXTERNAL_CONTACT_ROLES, INSTRUCTION_RULES, PREPARED_EMAIL_EVENTS, SUGGESTION_RULES, type Audience, type InstructionEvent, type ProjectEvent, type SuggestionEvent } from './notifications.rules.js';
import { NOTIFICATION_CATEGORIES } from '../../shared/constants/database.js';

export interface InstructionNotice {
  event: InstructionEvent;
  /** The person who did it. They are never told about their own action. */
  actorUserId: string;
  projectId: string;
  instruction: {
    id: string;
    reference: string;
    title: string;
    assignedProjectOrganisationId: string | null;
    createdBy: string;
    issuedBy: string | null;
  };
  /** Shown under the headline: the reason, question or answer, whichever the event carries. */
  note?: string | null | undefined;
}

const NOTE_LIMIT = 240;

async function resolveAudience(audience: Audience, notice: InstructionNotice, tx: Tx): Promise<string[]> {
  const { projectId, instruction } = notice;
  switch (audience) {
    case 'contractor':
      return repo.activeMembersWithRole(projectId, 'contractor_representative', instruction.assignedProjectOrganisationId, tx);
    case 'project_manager':
      return repo.activeMembersWithRole(projectId, 'project_manager', null, tx);
    case 'verifier':
      return (await projectHasClerkOfWorks(projectId))
        ? repo.activeMembersWithRole(projectId, 'clerk_of_works', null, tx)
        : repo.activeMembersWithRole(projectId, 'project_manager', null, tx);
    case 'issuer':
      return [instruction.issuedBy ?? instruction.createdBy];
  }
}

/**
 * Tells the right people that something happened to an instruction. Call it inside the transaction of the change, like recordAudit:
 * if the change rolls back, so do the notifications (and the emails queued with them). Each person gets one message however many of the
 * rules name them, and never about their own action. Returns how many people were told.
 */
export async function notifyInstruction(tx: Tx, notice: InstructionNotice): Promise<number> {
  const rule = INSTRUCTION_RULES[notice.event];
  const wanted = new Set<string>();
  for (const audience of rule.audience) {
    for (const userId of await resolveAudience(audience, notice, tx)) wanted.add(userId);
  }
  wanted.delete(notice.actorUserId);
  // A person who has left the project (the issuer may have) is not told about it.
  const recipients = await repo.stillOnProject(notice.projectId, [...wanted], tx);
  const note = notice.note?.trim();
  const body = note ? (note.length > NOTE_LIMIT ? `${note.slice(0, NOTE_LIMIT - 1).trimEnd()}…` : note) : notice.instruction.title;
  const created = await repo.insertMany(
    recipients.map((userId) => ({
      userId,
      projectId: notice.projectId,
      category: 'instruction',
      event: notice.event,
      entityType: 'instruction',
      entityId: notice.instruction.id,
      title: rule.title(notice.instruction.reference),
      body,
      actorUserId: notice.actorUserId,
    })),
    tx,
  );
  // The same message also goes by email, to those who have not switched that off. The worker sends it after this commits.
  // The administrator's master switch: while email is off, nothing is queued (the bell still shows everything).
  if (await isEmailEnabled()) {
    // The contractor, client and beneficiary are emailed about a new instruction by the person who issued it, from their own mail app.
    const external = PREPARED_EMAIL_EVENTS.includes(notice.event) ? await repo.externalContacts(notice.projectId, created.map((row) => row.userId), EXTERNAL_CONTACT_ROLES, tx) : new Set<string>();
    await repo.queueEmails(created.filter((row) => !external.has(row.userId)), tx);
  }
  return recipients.length;
}

/** Tells one named person about an instruction, whatever their role (the new link a project manager sends to a contact). Call inside the change's transaction. */
export async function notifyInstructionContact(
  tx: Tx,
  notice: { event: 'instruction.link_renewed'; actorUserId: string; projectId: string; recipientUserId: string; instruction: { id: string; reference: string; title: string } },
): Promise<void> {
  const created = await repo.insertMany(
    [
      {
        userId: notice.recipientUserId,
        projectId: notice.projectId,
        category: 'instruction',
        event: notice.event,
        entityType: 'instruction',
        entityId: notice.instruction.id,
        title: INSTRUCTION_RULES[notice.event].title(notice.instruction.reference),
        body: notice.instruction.title,
        actorUserId: notice.actorUserId,
      },
    ],
    tx,
  );
  if (await isEmailEnabled()) await repo.queueEmails(created, tx);
}

/**
 * Reminds the person who prepared an instruction's email, and the project managers, that it was never confirmed as sent. One message per
 * instruction, naming the people still waiting for it. Call inside the change's transaction.
 */
export async function notifyEmailUnconfirmed(
  tx: Tx,
  notice: { projectId: string; issuerUserId: string; instruction: { id: string; reference: string; title: string }; contactNames: string[] },
): Promise<void> {
  const wanted = new Set<string>([notice.issuerUserId, ...(await repo.activeMembersWithRole(notice.projectId, 'project_manager', null, tx))]);
  const recipients = await repo.stillOnProject(notice.projectId, [...wanted], tx);
  const created = await repo.insertMany(
    recipients.map((userId) => ({
      userId,
      projectId: notice.projectId,
      category: 'instruction',
      event: 'instruction.email_unconfirmed',
      entityType: 'instruction',
      entityId: notice.instruction.id,
      title: INSTRUCTION_RULES['instruction.email_unconfirmed'].title(notice.instruction.reference),
      body: `Not confirmed as sent to ${notice.contactNames.join(', ')}. Open the instruction and tap "I sent it", or send it from the platform.`,
      actorUserId: null,
    })),
    tx,
  );
  if (await isEmailEnabled()) await repo.queueEmails(created, tx);
}

export interface SuggestionNotice {
  event: SuggestionEvent;
  actorUserId: string;
  projectId: string;
  suggestion: { id: string; reference: string; description: string; recordedBy: string };
  /** The decision's reason, shown instead of the description when there is one. */
  note?: string | null | undefined;
}

/** Tells the project manager a suggestion was raised, or the person who wrote it that it was decided. Call inside the change's transaction. */
export async function notifySuggestion(tx: Tx, notice: SuggestionNotice): Promise<number> {
  const rule = SUGGESTION_RULES[notice.event];
  const wanted = rule.audience === 'recorder' ? [notice.suggestion.recordedBy] : await repo.activeMembersWithRole(notice.projectId, 'project_manager', null, tx);
  const recipients = await repo.stillOnProject(notice.projectId, wanted.filter((userId) => userId !== notice.actorUserId), tx);
  const text = (notice.note?.trim() || notice.suggestion.description).trim();
  const body = text.length > NOTE_LIMIT ? `${text.slice(0, NOTE_LIMIT - 1).trimEnd()}…` : text;
  const created = await repo.insertMany(
    recipients.map((userId) => ({
      userId,
      projectId: notice.projectId,
      category: 'suggestion',
      event: notice.event,
      entityType: 'suggestion',
      entityId: notice.suggestion.id,
      title: rule.title(notice.suggestion.reference),
      body,
      actorUserId: notice.actorUserId,
    })),
    tx,
  );
  if (await isEmailEnabled()) await repo.queueEmails(created, tx);
  return recipients.length;
}

export interface ProjectNotice {
  event: ProjectEvent;
  actorUserId: string;
  projectId: string;
  title: string;
  body: string;
}

/**
 * Tells a project's project managers and the Project Leads that something happened to the project itself (for example its phase
 * changed). Call inside the change's transaction. The person who made the change is not told.
 */
export async function notifyProject(tx: Tx, notice: ProjectNotice): Promise<number> {
  const wanted = new Set<string>([
    ...(await repo.activeMembersWithRole(notice.projectId, 'project_manager', null, tx)),
    ...(await repo.activeSystemRoleHolders('main_consultant', tx)),
  ]);
  wanted.delete(notice.actorUserId);
  const text = notice.body.trim();
  const created = await repo.insertMany(
    [...wanted].map((userId) => ({
      userId,
      projectId: notice.projectId,
      category: 'project',
      event: notice.event,
      entityType: 'project',
      entityId: notice.projectId,
      title: notice.title,
      body: text.length > NOTE_LIMIT ? `${text.slice(0, NOTE_LIMIT - 1).trimEnd()}…` : text,
      actorUserId: notice.actorUserId,
    })),
    tx,
  );
  if (await isEmailEnabled()) await repo.queueEmails(created, tx);
  return created.length;
}

const present = (row: repo.NotificationRow) => ({
  id: row.id,
  projectId: row.projectId,
  projectName: row.projectName,
  projectReference: row.projectReference,
  projectSlug: row.projectSlug,
  category: row.category,
  event: row.event,
  entityType: row.entityType,
  entityId: row.entityId,
  title: row.title,
  body: row.body,
  createdAt: row.createdAt,
  readAt: row.readAt,
});

export async function inbox(userId: string, query: { limit: number; unreadOnly: boolean }) {
  const [items, unreadCount] = await Promise.all([repo.listFor(userId, query.limit, query.unreadOnly), repo.countUnread(userId)]);
  return { unreadCount, items: items.map(present) };
}

export async function markRead(userId: string, id: string) {
  if (!(await repo.markRead(userId, id))) throw new NotFoundError('Notification not found');
  return { id };
}

export async function markAllRead(userId: string) {
  return { updated: await repo.markAllRead(userId) };
}

export async function preferences(userId: string) {
  const saved = new Map((await repo.listPreferences(userId)).map((row) => [row.category, row.emailEnabled]));
  return {
    categories: NOTIFICATION_CATEGORIES.map((category) => ({ category, label: CATEGORY_LABELS[category], emailEnabled: saved.get(category) ?? true })),
  };
}

export async function setPreference(userId: string, category: (typeof NOTIFICATION_CATEGORIES)[number], emailEnabled: boolean) {
  await repo.setPreference(userId, category, emailEnabled);
  return { category, label: CATEGORY_LABELS[category], emailEnabled };
}

export interface AlertNotice {
  userId: string;
  projectId: string;
  /** For example "alert.overdue". */
  event: string;
  entityType: 'instruction' | 'project';
  entityId: string;
  title: string;
  body: string;
  /** Email it now (the person chose "each alert by email"); otherwise it waits for the morning summary. */
  emailNow: boolean;
  /** The person has nothing to read in the bell: it is already marked read (the morning summary itself). */
  alreadyRead?: boolean;
}

/** An alert, or the morning summary, for one person: a bell message, and an email when wanted. Call inside the sweep's transaction. */
export async function createAlertNotification(tx: Tx, notice: AlertNotice): Promise<void> {
  const created = await repo.insertMany(
    [
      {
        userId: notice.userId,
        projectId: notice.projectId,
        category: 'instruction',
        event: notice.event,
        entityType: notice.entityType,
        entityId: notice.entityId,
        title: notice.title,
        body: notice.body,
        actorUserId: null,
        ...(notice.alreadyRead ? { readAt: new Date() } : {}),
      },
    ],
    tx,
  );
  if (notice.emailNow && (await isEmailEnabled())) await repo.queueEmails(created, tx);
}
