import { logger } from '../../config/logger.js';
import { getAlertSettings } from '../settings/index.js';
import { withTransaction } from '../../database/transaction.js';
import { getEmailSender, type EmailSender } from '../../infrastructure/email/index.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { createContactLink, withdrawLinks } from '../access-links/index.js';
import { recordAudit } from '../audit-logs/index.js';
import { notifyEmailUnconfirmed } from '../notifications/index.js';
import { isEmailEnabled } from '../settings/index.js';
import { appBaseUrl, buildDraft, draftHtml } from './instruction-emails.draft.js';
import * as repo from './instruction-emails.repository.js';

export interface RequestMeta {
  requestId: string;
}

/** An email goes out about an instruction that has been issued and is still open. */
const SENDABLE = ['issued', 'acknowledged', 'in_progress', 'submitted_for_verification', 'site_verified', 'reopened', 'paused', 'on_hold'];
export const REMINDER_AFTER_MS = 24 * 3_600_000;

async function requireSendable(projectId: string, instructionId: string) {
  const facts = await repo.findInstruction(projectId, instructionId);
  if (!facts) throw new NotFoundError('Instruction not found');
  if (!SENDABLE.includes(facts.status)) throw new ConflictError('The email can be prepared once the instruction has been issued, and while it is still open.');
  return facts;
}

export interface PrepareRequest {
  /** Whole parties to prepare for. The contractor's representatives when nothing is said. */
  parties?: repo.Party[];
  /** Or only these people (the issuer pressed "Prepare email" on one row). */
  userIds?: string[];
  /** Prepare a reminder (a nudge) rather than the issue email. */
  reminder?: boolean;
}

/** Who is emailed about the instruction: everyone who receives their own email and already has one prepared, plus those being prepared now. */
async function recipientNames(instructionId: string, contacts: repo.Contact[], preparing: repo.Contact[]): Promise<Map<string, string>> {
  const latest = await repo.latestForInstruction(instructionId);
  const names = new Map<string, string>();
  for (const row of latest) {
    const contact = contacts.find((entry) => entry.userId === row.recipientUserId);
    if (contact && contact.mode === 'receives') names.set(contact.userId, contact.fullName);
  }
  for (const contact of preparing) names.set(contact.userId, contact.fullName);
  return names;
}

const othersThan = (names: Map<string, string>, userId: string) => [...names].filter(([id]) => id !== userId).map(([, name]) => name);

/** A copy-only person is copied only on the email of someone in their own organisation, so no one meets another party's personal link. */
const copiedOnEmailOf = (contacts: repo.Contact[], receiver: repo.Contact) => contacts.filter((entry) => entry.mode === 'copy_only' && entry.projectOrganisationId === receiver.projectOrganisationId && entry.userId !== receiver.userId);

/**
 * Prepares the email to each chosen representative for the person to send from their own mail app. Each one gets their own personal link,
 * so one person's link is never in another's email. An earlier email that nobody confirmed is replaced and its link withdrawn; one already
 * confirmed as sent keeps working. The link in each text is shown here once, and is not stored anywhere. People set to "copy only" are
 * copied on the email of a colleague in the same organisation.
 */
export async function prepare(actor: AuthContext, projectId: string, instructionId: string, meta: RequestMeta, request: PrepareRequest = {}) {
  const facts = await requireSendable(projectId, instructionId);
  const [contacts, team, issuer] = await Promise.all([repo.emailContacts(projectId, facts.assignedProjectOrganisationId), repo.teamToCopy(projectId, actor.userId), repo.issuerProfile(actor.userId)]);
  const parties = request.parties ?? ['contractor'];
  const chosen = contacts.filter((contact) => contact.mode === 'receives' && (request.userIds ? request.userIds.includes(contact.userId) : parties.includes(contact.party)));
  if (request.userIds && chosen.length === 0) throw new NotFoundError('Nobody to email: that person does not receive email about this instruction.');
  const names = await recipientNames(facts.id, contacts, chosen);
  const now = new Date();
  const base = appBaseUrl();
  const drafts = await withTransaction(async (tx) => {
    const out: { emailId: string; contactUserId: string; party: repo.Party; name: string; to: string; cc: string[]; subject: string; body: string }[] = [];
    for (const contact of chosen) {
      const waiting = await repo.waitingFor(facts.id, contact.userId, tx);
      await withdrawLinks(tx, waiting.map((row) => row.linkId), actor.userId);
      await repo.supersede(waiting.map((row) => row.id), now, tx);
      const { token, linkId } = await createContactLink(tx, { projectId, instructionId: facts.id, recipientUserId: contact.userId, createdBy: actor.userId, requestId: meta.requestId });
      const row = await repo.insertEmail({ projectId, instructionId: facts.id, recipientUserId: contact.userId, linkId, preparedBy: actor.userId }, tx);
      await recordAudit(tx, { actorUserId: actor.userId, action: 'instruction.email_prepared', entityType: 'instruction', entityId: facts.id, projectId, newValue: { emailId: row.id, recipientUserId: contact.userId, party: contact.party }, requestId: meta.requestId });
      const draft = buildDraft({ contactName: contact.fullName, projectName: facts.projectName, projectReference: facts.projectReference, reference: facts.reference, title: facts.title, dueDate: facts.dueDate, link: `${base}/l/${token}`, issuerName: issuer.fullName, issuerTitle: issuer.jobTitle, followUp: facts.followsInstructionId !== null, alsoSentTo: othersThan(names, contact.userId), ...(request.reminder ? { reminder: true } : {}) });
      const cc = [...new Set([...team, ...copiedOnEmailOf(contacts, contact).map((entry) => entry.email)])];
      out.push({ emailId: row.id, contactUserId: contact.userId, party: contact.party, name: contact.fullName, to: contact.email, cc, ...draft });
    }
    return out;
  });
  return { reference: facts.reference, drafts };
}

export type EmailState = 'not_prepared' | 'prepared' | 'draft_opened' | 'sent_confirmed' | 'sent_platform' | 'copy_only';

/** For each outside representative: whether the email has been prepared, opened, and confirmed as sent; or whom a copy-only person is copied with. */
export async function status(projectId: string, instructionId: string) {
  const facts = await repo.findInstruction(projectId, instructionId);
  if (!facts) throw new NotFoundError('Instruction not found');
  const [contacts, latest] = await Promise.all([repo.emailContacts(projectId, facts.assignedProjectOrganisationId), repo.latestForInstruction(instructionId)]);
  const byUser = new Map(latest.map((row) => [row.recipientUserId, row]));
  return {
    contacts: contacts.map((contact) => {
      const row = byUser.get(contact.userId);
      const copied = contact.mode === 'copy_only' ? contacts.filter((entry) => entry.mode === 'receives' && entry.projectOrganisationId === contact.projectOrganisationId).map((entry) => entry.fullName) : [];
      const state: EmailState = contact.mode === 'copy_only' ? 'copy_only' : !row ? 'not_prepared' : row.confirmedAt ? (row.method === 'platform' ? 'sent_platform' : 'sent_confirmed') : row.openedAt ? 'draft_opened' : 'prepared';
      return {
        contactUserId: contact.userId,
        party: contact.party,
        name: contact.fullName,
        email: contact.email,
        emailId: contact.mode === 'copy_only' ? null : (row?.id ?? null),
        state,
        copiedOn: copied,
        preparedAt: row?.preparedAt ?? null,
        confirmedAt: row?.confirmedAt ?? null,
        confirmedByName: row?.confirmedByName ?? null,
      };
    }),
  };
}

async function requireEmail(projectId: string, instructionId: string, emailId: string) {
  const row = await repo.findEmail(projectId, instructionId, emailId);
  if (!row) throw new NotFoundError('Email not found');
  return row;
}

/** The person opened the draft in their mail app or Gmail. It is recorded, so the panel can say "draft opened". */
export async function markOpened(actor: AuthContext, projectId: string, instructionId: string, emailId: string) {
  await requireEmail(projectId, instructionId, emailId);
  await repo.markOpened(emailId, new Date());
  return { emailId };
}

/** "I sent it": the person confirms they pressed Send. */
export async function confirmSent(actor: AuthContext, projectId: string, instructionId: string, emailId: string, meta: RequestMeta) {
  const row = await requireEmail(projectId, instructionId, emailId);
  if (row.confirmedAt) return { emailId, alreadyConfirmed: true };
  await withTransaction(async (tx) => {
    await repo.markConfirmed(emailId, actor.userId, 'mail_app', new Date(), tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'instruction.email_confirmed', entityType: 'instruction', entityId: instructionId, projectId, newValue: { emailId, recipientUserId: row.recipientUserId, method: row.method ?? 'mail_app' }, requestId: meta.requestId });
  });
  return { emailId, alreadyConfirmed: false };
}

/**
 * Sends the prepared email from the platform instead, through the same mail service as every other message. The words are built here again
 * (never taken from the browser), with a fresh link that replaces the one in the draft that was not used.
 */
export async function sendFromPlatform(actor: AuthContext, projectId: string, instructionId: string, emailId: string, meta: RequestMeta, sender: EmailSender = getEmailSender()) {
  const facts = await requireSendable(projectId, instructionId);
  const row = await requireEmail(projectId, instructionId, emailId);
  if (row.confirmedAt) throw new ConflictError('This email was already sent.');
  if (!(await isEmailEnabled())) throw new ConflictError('Email is switched off by the administrator, so the platform cannot send it. Send it from your own mail app instead.');
  const contacts = await repo.emailContacts(projectId, facts.assignedProjectOrganisationId);
  const contact = contacts.find((entry) => entry.userId === row.recipientUserId && entry.mode === 'receives');
  if (!contact) throw new ConflictError('That person no longer receives email about this instruction.');
  const names = await recipientNames(facts.id, contacts, [contact]);
  const issuer = await repo.issuerProfile(actor.userId);

  const { token, linkId } = await withTransaction(async (tx) => {
    const made = await createContactLink(tx, { projectId, instructionId, recipientUserId: contact.userId, createdBy: actor.userId, requestId: meta.requestId });
    return made;
  });
  const draft = buildDraft({ contactName: contact.fullName, projectName: facts.projectName, projectReference: facts.projectReference, reference: facts.reference, title: facts.title, dueDate: facts.dueDate, link: `${appBaseUrl()}/l/${token}`, issuerName: issuer.fullName, issuerTitle: issuer.jobTitle, followUp: facts.followsInstructionId !== null, alsoSentTo: othersThan(names, contact.userId) });
  const result = await sender.send({ to: contact.email, toName: contact.fullName, subject: draft.subject, text: draft.body, html: draftHtml(draft.body) });
  if (result.kind !== 'sent') {
    // Nothing went: the new link is withdrawn so it cannot be found anywhere, and the draft stays as it was.
    await withTransaction((tx) => withdrawLinks(tx, [linkId], actor.userId));
    logger.warn({ emailId, result: result.kind }, 'The prepared email could not be sent from the platform');
    throw new ConflictError('The platform could not send this email just now. Send it from your own mail app, or try again in a few minutes.');
  }
  await withTransaction(async (tx) => {
    await withdrawLinks(tx, [row.linkId], actor.userId);
    await repo.setLink(emailId, linkId, tx);
    await repo.setMethod(emailId, 'platform', tx);
    await repo.markConfirmed(emailId, actor.userId, 'platform', new Date(), tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'instruction.email_sent', entityType: 'instruction', entityId: instructionId, projectId, newValue: { emailId, recipientUserId: contact.userId, method: 'platform' }, requestId: meta.requestId });
  });
  return { emailId, sentTo: contact.email };
}

/**
 * Chases emails that were prepared more than a day ago and never confirmed: the person who prepared them and the project manager are told,
 * once per instruction. Nothing is sent to the contractor by this.
 */
export async function remindUnconfirmed(now = new Date()): Promise<number> {
  const setting = (await getAlertSettings()).unconfirmedReminder;
  if (!setting.enabled) return 0;
  const due = await repo.dueReminders(new Date(now.getTime() - setting.hours * 3_600_000));
  const byInstruction = new Map<string, typeof due>();
  for (const row of due) byInstruction.set(row.instructionId, [...(byInstruction.get(row.instructionId) ?? []), row]);
  let told = 0;
  for (const [instructionId, rows] of byInstruction) {
    const first = rows[0]!;
    await withTransaction(async (tx) => {
      await notifyEmailUnconfirmed(tx, { projectId: first.projectId, issuerUserId: first.preparedBy, instruction: { id: instructionId, reference: first.reference, title: first.title }, contactNames: [...new Set(rows.map((row) => row.contactName))] });
      await repo.markReminded(rows.map((row) => row.id), now, tx);
    });
    told += 1;
  }
  return told;
}

/** Looks for unconfirmed emails every ten minutes, for as long as the API runs. Returns a function that stops it. */
export function startEmailReminders(intervalMs = 600_000): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    remindUnconfirmed()
      .catch((error: unknown) => logger.error({ err: error }, 'Chasing unconfirmed emails failed'))
      .finally(() => {
        running = false;
      });
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
