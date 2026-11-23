import { logger } from '../../config/logger.js';
import { withTransaction, type Tx } from '../../database/transaction.js';
import { getEmailSender, type EmailSender } from '../../infrastructure/email/index.js';
import { AppError } from '../../shared/errors/app-error.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import type { Visibility } from '../../shared/constants/database.js';
import { recordAudit } from '../audit-logs/index.js';
import { attachmentFilesForLink, confirmAttachment, registerAttachment, type RegisterAttachmentInput } from '../attachments/index.js';
import { can, getVisibleVisibilities } from '../authorization/index.js';
import { isEmailEnabled } from '../settings/index.js';
import { notifyInstruction, notifyInstructionContact } from '../notifications/index.js';
import type { EmailLinkProvider } from '../notifications/index.js';
import { addInstructionResponse, INSTRUCTION_STATUS_LABEL, INSTRUCTION_TYPE_LABEL, instructionSheet, transitionInstruction } from '../site-instructions/index.js';
import { actionBlock, actionsFor, CODE_MAX_ATTEMPTS, CODE_MINUTES, CODES_PER_HOUR, EMAIL_ONLY_ROLES, linkState, OPEN_AUDIT_GAP_MS, PASS_MINUTES, RENEWAL_REQUEST_GAP_MS, type LinkAction, type LinkState } from './access-links.rules.js';
import { hashCode, hashToken, looksLikeToken, newCode, newToken, readPass, sameText, signPass } from './access-links.token.js';
import * as repo from './access-links.repository.js';

export interface RequestMeta {
  requestId: string;
}

/**
 * The email worker's hook: makes a link for a person who has never signed in, when the email is about an instruction and the person is
 * one to reach by email alone (a contractor, client or beneficiary representative on the project). Returns the token to put in the email.
 * A second try of the same email withdraws the first try's link, so one email has one working link.
 */
export const provideEmailLink: EmailLinkProvider = async (input) => {
  if (input.entityType !== 'instruction' || input.userStatus !== 'invited' || !input.roleKey || !EMAIL_ONLY_ROLES.includes(input.roleKey)) return null;
  const token = newToken();
  const now = new Date();
  await withTransaction(async (tx) => {
    await repo.revokeForDelivery(input.deliveryId, now, tx);
    const link = await repo.insertLink(
      { tokenHash: hashToken(token), projectId: input.projectId, recipientUserId: input.userId, recordType: 'instruction', recordId: input.entityId, purpose: 'view', deliveryId: input.deliveryId, createdBy: null },
      tx,
    );
    await recordAudit(tx, {
      actorUserId: null,
      action: 'link.issued',
      entityType: 'instruction',
      entityId: input.entityId,
      projectId: input.projectId,
      newValue: { linkId: link.id, recipientUserId: input.userId, purpose: 'view' },
      requestId: null,
    });
  });
  return token;
};

export type LinkView =
  | { state: 'invalid' }
  | { state: 'revoked' | 'expired'; projectName: string }
  | {
      state: 'valid';
      contactName: string;
      project: { name: string; reference: string };
      instruction: {
        id: string;
        reference: string;
        title: string;
        body: string;
        status: string;
        statusLabel: string;
        typeLabel: string | null;
        dueDate: string | null;
        isOverdue: boolean;
        issuedAt: Date | null;
        issuedByName: string | null;
        /** Set once the instruction is closed: the last day the link opens it. */
        linkEndsOn: string | null;
      };
      files: Awaited<ReturnType<typeof attachmentFilesForLink>>;
      /** Who acknowledged the instruction, and when; null while nobody has. One person's acknowledgement counts for the whole organisation. */
      acknowledgedBy: { name: string; at: Date; recordedByName: string | null; recordedMethod: string | null; happenedAt: string | null } | null;
      /** The questions and answers on this instruction. */
      conversation: { id: string; kind: string; body: string; authorName: string; at: Date; fromYou: boolean; recordedByName: string | null; recordedMethod: string | null; happenedAt: Date | null }[];
      /** What this person can do from the page, and why nothing can be done when the link is too old or the instruction is closed. */
      actions: { available: LinkAction[]; blockedReason: string | null };
    };

interface Resolved {
  link: repo.AccessLinkRow;
  facts: repo.InstructionFacts;
  recipient: repo.Recipient;
  state: LinkState;
}

/** Finds the link, its instruction and its person, and works out whether it still opens. Null for anything that is not a link of ours. */
async function resolve(token: string, now: Date): Promise<Resolved | null> {
  if (!looksLikeToken(token)) return null;
  const link = await repo.findByHash(hashToken(token));
  if (!link || link.recordType !== 'instruction') return null;
  const facts = await repo.findInstructionFacts(link.recordId);
  const recipient = await repo.findRecipient(link.recipientUserId, link.projectId);
  if (!facts || !recipient || facts.projectId !== link.projectId) return null;
  let state = linkState({ revokedAt: link.revokedAt, instructionStatus: facts.status, instructionUpdatedAt: facts.updatedAt, now });
  // A person who has left the project, or been disabled, no longer reads through an old link.
  if (state === 'valid' && (recipient.roleKey === null || recipient.userStatus === 'disabled')) state = 'revoked';
  return { link, facts, recipient, state };
}

const CLOSED_LINK_DAYS = 90;
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

/**
 * What the page behind an email link shows. Read-only and safe to fetch more than once (an email scanner may open it before the person
 * does). It shows what this person's role may see and no more, however the link was made.
 */
export async function openLink(token: string, meta: RequestMeta, now = new Date()): Promise<LinkView> {
  const found = await resolve(token, now);
  if (!found) return { state: 'invalid' };
  const { link, facts, recipient, state } = found;
  if (state !== 'valid') return { state, projectName: facts.projectName };

  const visibilities = await getVisibleVisibilities(recipient.userId, 'instruction:view', facts.projectId);
  if (facts.status === 'draft' || !visibilities.includes(facts.visibility as Visibility)) return { state: 'invalid' };
  const fileVisibilities = await getVisibleVisibilities(recipient.userId, 'document:view', facts.projectId);
  const files = fileVisibilities.includes(facts.visibility as Visibility) ? await attachmentFilesForLink(facts.projectId, facts.id) : [];

  const previous = link.lastOpenedAt;
  await withTransaction(async (tx) => {
    await repo.markOpened(link.id, now, tx);
    if (!previous || now.getTime() - previous.getTime() >= OPEN_AUDIT_GAP_MS) {
      await recordAudit(tx, {
        actorUserId: recipient.userId,
        action: 'link.opened',
        entityType: 'instruction',
        entityId: facts.id,
        projectId: facts.projectId,
        newValue: { linkId: link.id, channel: 'email_link' },
        requestId: meta.requestId,
      });
    }
  });

  const today = isoDay(now);
  const closed = facts.status === 'completed' || facts.status === 'withdrawn';
  const resource = { projectId: facts.projectId, visibility: facts.visibility as Visibility };
  const blockedReason = actionBlock({ linkCreatedAt: link.createdAt, instructionStatus: facts.status, now });
  const available = blockedReason ? [] : actionsFor({ status: facts.status, canAcknowledge: await can(recipient.userId, 'instruction:acknowledge', resource), canRespond: await can(recipient.userId, 'instruction:respond', resource) });
  const [acknowledgedBy, talk] = await Promise.all([repo.findAcknowledgement(facts.id), repo.listConversation(facts.id)]);
  return {
    state: 'valid',
    contactName: recipient.fullName,
    project: { name: facts.projectName, reference: facts.projectReference },
    instruction: {
      id: facts.id,
      reference: facts.reference,
      title: facts.title,
      body: facts.body,
      status: facts.status,
      statusLabel: INSTRUCTION_STATUS_LABEL[facts.status] ?? facts.status,
      typeLabel: facts.instructionType ? (INSTRUCTION_TYPE_LABEL[facts.instructionType] ?? facts.instructionType) : null,
      dueDate: facts.dueDate,
      isOverdue: facts.dueDate !== null && facts.dueDate < today && !closed,
      issuedAt: facts.issuedAt,
      issuedByName: facts.issuedByName,
      linkEndsOn: closed ? isoDay(new Date(facts.updatedAt.getTime() + CLOSED_LINK_DAYS * 86_400_000)) : null,
    },
    files,
    acknowledgedBy,
    conversation: talk.map((row) => ({ id: row.id, kind: row.kind, body: row.body, authorName: row.authorName, at: row.createdAt, fromYou: row.authorUserId === recipient.userId, recordedByName: row.recordedByName, recordedMethod: row.recordedMethod, happenedAt: row.happenedAt })),
    actions: { available, blockedReason },
  };
}

/**
 * "Send me a new one": a person whose link no longer works asks, and the project manager is told. It answers the same whatever the token
 * is, so it cannot be used to find out which links exist, and it tells the project manager at most once a day per link.
 */
export async function requestNewLink(token: string, meta: RequestMeta, now = new Date()): Promise<{ received: true }> {
  const found = await resolve(token, now).catch((error: unknown) => {
    logger.error({ err: error }, 'Could not look up a link for a renewal request');
    return null;
  });
  if (!found) return { received: true };
  const { link, facts, recipient } = found;
  if (link.renewalRequestedAt && now.getTime() - link.renewalRequestedAt.getTime() < RENEWAL_REQUEST_GAP_MS) return { received: true };
  await withTransaction(async (tx) => {
    await repo.markRenewalRequested(link.id, now, tx);
    await notifyInstruction(tx, {
      event: 'instruction.link_requested',
      actorUserId: recipient.userId,
      projectId: facts.projectId,
      instruction: { id: facts.id, reference: facts.reference, title: facts.title, assignedProjectOrganisationId: null, createdBy: recipient.userId, issuedBy: null },
      note: `${recipient.fullName} asks for a new link to this instruction.`,
    });
    await recordAudit(tx, { actorUserId: recipient.userId, action: 'link.renewal_requested', entityType: 'instruction', entityId: facts.id, projectId: facts.projectId, newValue: { linkId: link.id }, requestId: meta.requestId });
  });
  return { received: true };
}

/** For the project manager and administrators: who has been sent a link to this instruction and whether they have opened it. */
export async function listForInstruction(projectId: string, instructionId: string) {
  const facts = await repo.findInstructionFacts(instructionId);
  if (facts?.projectId !== projectId) throw new NotFoundError('Instruction not found');
  const contacts = await repo.summariseForInstruction(instructionId, projectId);
  return {
    contacts: contacts.map((contact) => ({
      userId: contact.userId,
      fullName: contact.fullName,
      email: contact.email,
      roleKey: contact.roleKey,
      hasAccount: contact.userStatus === 'active',
      linksSent: contact.linksSent,
      workingLinks: contact.workingLinks,
      lastSentAt: contact.lastSentAt,
      lastOpenedAt: contact.lastOpenedAt,
      openCount: contact.openCount,
    })),
  };
}

async function requireContact(projectId: string, instructionId: string, userId: string) {
  const facts = await repo.findInstructionFacts(instructionId);
  if (facts?.projectId !== projectId) throw new NotFoundError('Instruction not found');
  const recipient = await repo.findRecipient(userId, projectId);
  if (!recipient) throw new NotFoundError('Contact not found');
  const known = (await repo.summariseForInstruction(instructionId, projectId)).some((contact) => contact.userId === userId);
  if (!known) throw new NotFoundError('That person has not been sent a link to this instruction');
  return { facts, recipient };
}

/** Withdraws every working link a person has to this instruction. They can be sent a fresh one later. */
export async function revokeForContact(actor: AuthContext, projectId: string, instructionId: string, userId: string, meta: RequestMeta) {
  const { facts } = await requireContact(projectId, instructionId, userId);
  return withTransaction(async (tx) => {
    const withdrawn = await repo.revokeForContact(instructionId, userId, actor.userId, new Date(), tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'link.revoked', entityType: 'instruction', entityId: facts.id, projectId, newValue: { recipientUserId: userId, withdrawn }, requestId: meta.requestId });
    return { withdrawn };
  });
}

/**
 * Sends a person a fresh link. Their old links are withdrawn first (an old link is never brought back), and the new one goes out in an
 * ordinary email, the same way every other message does.
 */
export async function renewForContact(actor: AuthContext, projectId: string, instructionId: string, userId: string, meta: RequestMeta) {
  const { facts } = await requireContact(projectId, instructionId, userId);
  return withTransaction(async (tx) => {
    const withdrawn = await repo.revokeForContact(instructionId, userId, actor.userId, new Date(), tx);
    await notifyInstructionContact(tx, {
      event: 'instruction.link_renewed',
      actorUserId: actor.userId,
      projectId,
      recipientUserId: userId,
      instruction: { id: facts.id, reference: facts.reference, title: facts.title },
    });
    await recordAudit(tx, { actorUserId: actor.userId, action: 'link.renewed', entityType: 'instruction', entityId: facts.id, projectId, newValue: { recipientUserId: userId, withdrawn }, requestId: meta.requestId });
    return { withdrawn, queued: true };
  });
}

/* ------------------------------ acting through a link ------------------------------ */

const WRONG_LINK = 'This link no longer works. Ask your project manager for a new one.';

const maskEmail = (email: string): string => {
  const [name = '', domain = ''] = email.split('@');
  return `${name.slice(0, 1)}***@${domain}`;
};

function codeEmail(name: string, projectName: string, code: string) {
  const first = name.trim().split(/\s+/)[0] ?? '';
  const text = [
    first ? `Hello ${first},` : 'Hello,',
    '',
    `Your code to act on your instruction on ${projectName} is ${code}.`,
    `It works for ${CODE_MINUTES} minutes. If you did not ask for it, you can ignore this email: nothing happens without the code.`,
    '',
    '--',
    'Pleng Project Control',
  ].join('\n');
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px"><tr><td style="padding:20px 24px;background:#0e1438;color:#ffffff;border-radius:8px 8px 0 0;font-weight:bold">Pleng Project Control</td></tr><tr><td style="padding:24px"><p style="margin:0 0 12px">${first ? `Hello ${first},` : 'Hello,'}</p><p style="margin:0 0 8px">Your code to act on your instruction on ${projectName} is</p><p style="margin:0 0 16px;font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p><p style="margin:0;color:#6b7280;font-size:13px">It works for ${CODE_MINUTES} minutes. If you did not ask for it, ignore this email: nothing happens without the code.</p></td></tr></table></body></html>`;
  return { subject: `Your code: ${code}`, text, html };
}

/** The link must still open, and the instruction must be open and the link under 90 days old: otherwise nothing can be done through it. */
async function resolveForAction(token: string, now: Date): Promise<Resolved> {
  const found = await resolve(token, now);
  if (!found || found.state !== 'valid') throw new ConflictError(WRONG_LINK);
  const blocked = actionBlock({ linkCreatedAt: found.link.createdAt, instructionStatus: found.facts.status, now });
  if (blocked) throw new ConflictError(blocked);
  return found;
}

/**
 * Emails a six-digit code to the person the link was made for. Answers the same for a token that is not ours, so it cannot be used to
 * find out which links exist. At most three codes an hour per link.
 */
export async function sendCode(token: string, meta: RequestMeta, now = new Date(), sender: EmailSender = getEmailSender()): Promise<{ sentTo: string }> {
  const found = await resolve(token, now);
  if (!found) return { sentTo: 'your email address' };
  const { link, facts, recipient } = await resolveForAction(token, now);
  if ((await repo.countCodesSince(link.id, new Date(now.getTime() - 3_600_000))) >= CODES_PER_HOUR) {
    throw new AppError('RATE_LIMITED', 'A code was sent a few minutes ago. Check your email, or wait a little before asking for another.', 429);
  }
  if (!(await isEmailEnabled())) throw new ConflictError('Email is switched off at the moment, so a code cannot be sent. Contact your PLENG project manager.');
  const code = newCode();
  await repo.insertCode({ linkId: link.id, codeHash: hashCode(link.id, code), expiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000) });
  const result = await sender.send({ to: recipient.email, toName: recipient.fullName, ...codeEmail(recipient.fullName, facts.projectName, code) });
  if (result.kind !== 'sent') {
    logger.warn({ linkId: link.id, result: result.kind }, 'The code email was not sent');
    throw new ConflictError('We could not send the code just now. Please try again in a few minutes, or contact your PLENG project manager.');
  }
  await withTransaction((tx) => recordAudit(tx, { actorUserId: recipient.userId, action: 'link.code_sent', entityType: 'instruction', entityId: facts.id, projectId: facts.projectId, newValue: { linkId: link.id }, requestId: meta.requestId }));
  return { sentTo: maskEmail(recipient.email) };
}

/** Checks the code the person typed. The right one gives a pass for an hour; a wrong one counts, and five wrong tries lock that code. */
export async function verifyCode(token: string, code: string, meta: RequestMeta, now = new Date()): Promise<{ pass: string; expiresAt: Date }> {
  const { link, facts, recipient } = await resolveForAction(token, now);
  const stored = await repo.latestUnusedCode(link.id);
  if (!stored || stored.expiresAt.getTime() <= now.getTime()) throw new ValidationError('That code has run out. Ask for a new one.');
  if (stored.attempts >= CODE_MAX_ATTEMPTS) throw new ValidationError('Too many wrong tries. Ask for a new code.');
  if (!sameText(stored.codeHash, hashCode(link.id, code))) {
    await repo.addWrongTry(stored.id);
    const left = CODE_MAX_ATTEMPTS - stored.attempts - 1;
    throw new ValidationError(left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'That code is not right. Ask for a new code.');
  }
  if (!(await repo.useCode(stored.id, now))) throw new ValidationError('That code has already been used. Ask for a new one.');
  const expiresAt = new Date(now.getTime() + PASS_MINUTES * 60_000);
  await withTransaction((tx) => recordAudit(tx, { actorUserId: recipient.userId, action: 'link.verified', entityType: 'instruction', entityId: facts.id, projectId: facts.projectId, newValue: { linkId: link.id, channel: 'email_link' }, requestId: meta.requestId }));
  return { pass: signPass(link.id, expiresAt), expiresAt };
}

/** Everything an action needs: the link still works, the pass is for this link and has not run out, and who the person is. */
async function actionContext(token: string, pass: string | undefined, now: Date) {
  const found = await resolveForAction(token, now);
  const proof = readPass(pass, now);
  if (proof?.linkId !== found.link.id) throw new ForbiddenError('Confirm it is you first, with the code we email you.');
  const { recipient } = found;
  const actor: AuthContext = { userId: recipient.userId, organisationId: recipient.organisationId, email: recipient.email, fullName: recipient.fullName };
  return { ...found, actor };
}

export type LinkActionInput =
  | { action: 'acknowledge' | 'start_work' | 'submit_work'; note?: string | undefined }
  | { action: 'ask_question' | 'respond'; text: string };

/** Does what the person asked, by the same code the app uses, so every rule (state, permission, notification) is the app's own. */
export async function performAction(token: string, pass: string | undefined, input: LinkActionInput, meta: RequestMeta, now = new Date()) {
  const { facts, actor } = await actionContext(token, pass, now);
  const via = { ...meta, channel: 'email_link' as const };
  if ('text' in input) {
    await addInstructionResponse(actor, facts.projectId, facts.id, { kind: input.action === 'ask_question' ? 'clarification_request' : 'response', body: input.text }, via);
    return { done: input.action };
  }
  const to = { acknowledge: 'acknowledged', start_work: 'in_progress', submit_work: 'submitted_for_verification' } as const;
  const comment = input.note?.trim();
  await transitionInstruction(actor, facts.projectId, facts.id, { to: to[input.action], ...(comment ? { comment } : {}) }, via);
  return { done: input.action };
}

/** Step 1 of adding a file to the work being sent: the same registration the app uses, for this instruction only. */
export async function registerFile(token: string, pass: string | undefined, input: RegisterAttachmentInput, meta: RequestMeta, now = new Date()) {
  const { facts, actor } = await actionContext(token, pass, now);
  if (input.entityType !== 'instruction' || input.entityId !== facts.id || input.kind !== 'evidence') throw new ValidationError('A file can only be added to this instruction.');
  return registerAttachment(actor, facts.projectId, input, { ...meta, channel: 'email_link' });
}

/** Step 2: confirms the file arrived. */
export async function confirmFile(token: string, pass: string | undefined, attachmentId: string, meta: RequestMeta, now = new Date()) {
  const { facts, actor } = await actionContext(token, pass, now);
  return confirmAttachment(actor, facts.projectId, attachmentId, { ...meta, channel: 'email_link' });
}

/* --------------------------- links made by a person --------------------------- */

/**
 * A link a person puts in an email they prepared for one contact. Made inside the caller's transaction, and the token is handed back once:
 * it is not stored anywhere, so it can only go into that email.
 */
export async function createContactLink(tx: Tx, input: { projectId: string; instructionId: string; recipientUserId: string; createdBy: string; requestId: string }): Promise<{ token: string; linkId: string }> {
  const token = newToken();
  const link = await repo.insertLink(
    { tokenHash: hashToken(token), projectId: input.projectId, recipientUserId: input.recipientUserId, recordType: 'instruction', recordId: input.instructionId, purpose: 'view', createdBy: input.createdBy },
    tx,
  );
  await recordAudit(tx, {
    actorUserId: input.createdBy,
    action: 'link.issued',
    entityType: 'instruction',
    entityId: input.instructionId,
    projectId: input.projectId,
    newValue: { linkId: link.id, recipientUserId: input.recipientUserId, purpose: 'view' },
    requestId: input.requestId,
  });
  return { token, linkId: link.id };
}

/** Withdraws links that a newer email replaced. */
export async function withdrawLinks(tx: Tx, linkIds: string[], by: string): Promise<void> {
  await repo.revokeByIds(linkIds, by, new Date(), tx);
}

/** The printed instruction for a person reading from an email link: the app's own sheet, for what this person's role may see. */
export async function linkPdf(token: string, now = new Date()): Promise<{ buffer: Buffer; filename: string }> {
  const found = await resolve(token, now);
  if (found?.state !== 'valid') throw new NotFoundError('This link is not valid');
  const { facts, recipient } = found;
  const visibilities = await getVisibleVisibilities(recipient.userId, 'instruction:view', facts.projectId);
  if (facts.status === 'draft' || !visibilities.includes(facts.visibility as Visibility)) throw new NotFoundError('This link is not valid');
  const actor: AuthContext = { userId: recipient.userId, organisationId: recipient.organisationId, email: recipient.email, fullName: recipient.fullName };
  return instructionSheet(actor, facts.projectId, facts.id);
}
