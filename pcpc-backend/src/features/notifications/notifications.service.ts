import type { Tx } from '../../database/transaction.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { projectHasClerkOfWorks } from '../projects/index.js';
import * as repo from './notifications.repository.js';
import { INSTRUCTION_RULES, type Audience, type InstructionEvent } from './notifications.rules.js';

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
 * if the change rolls back, so do the notifications. Each person gets one message however many of the rules name them, and never
 * about their own action. Returns how many people were told.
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
  await repo.insertMany(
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
  return recipients.length;
}

const present = (row: repo.NotificationRow) => ({
  id: row.id,
  projectId: row.projectId,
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
