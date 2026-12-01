import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { withTransaction } from '../../database/transaction.js';
import { getEmailSender, type EmailSender } from '../../infrastructure/email/index.js';
import { AppError } from '../../shared/errors/app-error.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { ValidationError } from '../../shared/errors/validation-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { hashCode, hashToken, looksLikeToken, newCode, newToken, readPass, sameText, signPass } from '../access-links/index.js';
import { confirmAttachment, countAttachmentsUploadedBy, registerAttachment, registerAttachmentBody } from '../attachments/index.js';
import { recordAudit } from '../audit-logs/index.js';
import { inspectionPdf } from '../sim/index.js';
import { INSTRUCTION_STATUS_LABEL, addInstructionResponse, listInstructionResponses, listInstructions, transitionInstruction } from '../site-instructions/index.js';
import { createSuggestion, listSuggestions } from '../suggestions/index.js';
import { isEmailEnabled } from '../settings/index.js';
import { CODE_MAX_ATTEMPTS, CODE_MINUTES, CODES_PER_HOUR, OPEN_AUDIT_GAP_MS, PASS_MINUTES, SUGGESTIONS_PER_DAY, actionsFor, audienceFor, extendedExpiry, newExpiry, pageState, type PageState } from './guest-pages.rules.js';
import * as repo from './guest-pages.repository.js';
import type { ActionInput, FileInput } from './guest-pages.validation.js';

export interface RequestMeta {
  requestId: string;
}

const WRONG_PAGE = 'This page no longer works. Ask your project manager for a new one.';
const PAGE_SIZE = { limit: 200, offset: 0 } as const;

const asActor = (recipient: repo.Recipient): AuthContext => ({ userId: recipient.userId, organisationId: recipient.organisationId, email: recipient.email, fullName: recipient.fullName });

/* ------------------------------ the project manager's side ------------------------------ */

/**
 * Makes a guest page for one named outside contact on one inspection. The contact must be on the project as a contractor, client,
 * beneficiary or clerk of works; PLENG staff never get one. The link is handed back once (only a hash is kept), and any earlier page for the
 * same person and inspection is withdrawn, so only one works at a time.
 */
export async function createPage(actor: AuthContext, projectId: string, visitId: string, input: { recipientUserId: string }, meta: RequestMeta, now = new Date()) {
  const visit = await repo.findVisit(projectId, visitId);
  if (!visit) throw new NotFoundError('Inspection not found');
  const recipient = await repo.findRecipient(input.recipientUserId, projectId);
  if (!recipient) throw new NotFoundError('That person is not on this project');
  const audience = audienceFor(recipient.roleKey);
  if (!audience) throw new ValidationError('A guest page is for the contractor, client, beneficiary or clerk of works only. PLENG staff use the system.');
  if (recipient.userStatus === 'disabled') throw new ValidationError('That person\'s account is disabled');

  const token = newToken();
  return withTransaction(async (tx) => {
    const replaced = await repo.revokeForRecipient(visitId, recipient.userId, actor.userId, now, tx);
    const page = await repo.insertPage({ tokenHash: hashToken(token), projectId, siteVisitId: visitId, recipientUserId: recipient.userId, audience, expiresAt: newExpiry(now), createdBy: actor.userId }, tx);
    await recordAudit(tx, {
      actorUserId: actor.userId, action: 'guest_page.created', entityType: 'site_visit', entityId: visitId, projectId,
      newValue: { pageId: page.id, recipientUserId: recipient.userId, audience, expiresAt: page.expiresAt.toISOString(), replacedPages: replaced }, requestId: meta.requestId,
    });
    return { id: page.id, token, audience, recipientName: recipient.fullName, expiresAt: page.expiresAt };
  });
}

export async function listPages(projectId: string, visitId: string, now = new Date()) {
  if (!(await repo.findVisit(projectId, visitId))) throw new NotFoundError('Inspection not found');
  const rows = await repo.listForVisit(projectId, visitId);
  return rows.map((row) => ({ ...row, state: pageState({ revokedAt: row.revokedAt, expiresAt: row.expiresAt, now }) }));
}

export async function extendPage(actor: AuthContext, projectId: string, pageId: string, meta: RequestMeta, now = new Date()) {
  const page = await repo.findById(projectId, pageId);
  if (!page) throw new NotFoundError('Guest page not found');
  if (page.revokedAt) throw new ConflictError('This page was withdrawn. Make a new one instead.');
  const expiresAt = extendedExpiry(page.expiresAt, now);
  await withTransaction(async (tx) => {
    await repo.setExpiry(page.id, expiresAt, tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'guest_page.extended', entityType: 'site_visit', entityId: page.siteVisitId, projectId, previousValue: { expiresAt: page.expiresAt.toISOString() }, newValue: { pageId: page.id, expiresAt: expiresAt.toISOString() }, requestId: meta.requestId });
  });
  return { id: page.id, expiresAt };
}

export async function revokePage(actor: AuthContext, projectId: string, pageId: string, meta: RequestMeta, now = new Date()) {
  const page = await repo.findById(projectId, pageId);
  if (!page) throw new NotFoundError('Guest page not found');
  await withTransaction(async (tx) => {
    await repo.revokePage(page.id, actor.userId, now, tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'guest_page.revoked', entityType: 'site_visit', entityId: page.siteVisitId, projectId, newValue: { pageId: page.id }, requestId: meta.requestId });
  });
  return { id: page.id, revoked: true };
}

/* ------------------------------ the guest's side ------------------------------ */

interface Resolved {
  page: repo.GuestPageRow;
  recipient: repo.Recipient;
  visit: repo.VisitFacts;
  state: PageState;
}

/** Finds the page, its person and its inspection, and works out whether it still opens. Null for anything that is not a page of ours. */
async function resolve(token: string, now: Date): Promise<Resolved | null> {
  if (!looksLikeToken(token)) return null;
  const page = await repo.findByHash(hashToken(token));
  if (!page) return null;
  const [recipient, visit] = await Promise.all([repo.findRecipient(page.recipientUserId, page.projectId), repo.findVisit(page.projectId, page.siteVisitId)]);
  if (!recipient || !visit) return null;
  let state = pageState({ revokedAt: page.revokedAt, expiresAt: page.expiresAt, now });
  // A person who has left the project, been disabled or changed side no longer reads through an old page.
  if (state === 'valid' && (recipient.userStatus === 'disabled' || audienceFor(recipient.roleKey) !== page.audience)) state = 'revoked';
  return { page, recipient, visit, state };
}

async function resolveForAction(token: string, now: Date): Promise<Resolved> {
  const found = await resolve(token, now);
  if (!found || found.state !== 'valid') throw new ConflictError(WRONG_PAGE);
  return found;
}

export type GuestView =
  | { state: 'invalid' }
  | { state: 'revoked' | 'expired'; projectName: string }
  | {
      state: 'valid';
      contactName: string;
      audience: string;
      expiresAt: Date;
      project: { name: string; reference: string };
      inspection: { id: string; reference: string; purpose: string; status: string };
      instructions: { id: string; reference: string; title: string; body: string; status: string; statusLabel: string; dueDate: string | null; actions: string[]; photoCount: number; thread: { id: string; kind: string; body: string; fromYou: boolean; createdAt: Date }[] }[];
      suggestions: { id: string; reference: string; description: string; status: string; decisionReason: string | null; createdAt: Date }[];
      yourSuggestions: { id: string; reference: string; description: string; status: string; decisionReason: string | null; createdAt: Date }[];
    };

/**
 * What the page shows: the inspection's instructions and suggestions that this person's SIDE may read, nothing more. The same visibility
 * rules as the app apply, evaluated for the guest as a project member. Safe to fetch more than once (an email scanner may open it first).
 */
export async function openPage(token: string, meta: RequestMeta, now = new Date()): Promise<GuestView> {
  const found = await resolve(token, now);
  if (!found) return { state: 'invalid' };
  const { page, recipient, visit, state } = found;
  if (state !== 'valid') return { state, projectName: visit.projectName };
  const actor = asActor(recipient);

  const [instructionRows, suggestionRows, mine] = await Promise.all([
    listInstructions(actor, page.projectId, { siteVisitId: page.siteVisitId, ...PAGE_SIZE } as Parameters<typeof listInstructions>[2]),
    listSuggestions(actor, page.projectId, { siteVisitId: page.siteVisitId, ...PAGE_SIZE } as Parameters<typeof listSuggestions>[2]),
    repo.suggestionsFromPage(page.id),
  ]);

  const previous = page.lastOpenedAt;
  await withTransaction(async (tx) => {
    await repo.markOpened(page.id, now, tx);
    if (!previous || now.getTime() - previous.getTime() >= OPEN_AUDIT_GAP_MS) {
      await recordAudit(tx, { actorUserId: recipient.userId, action: 'guest_page.opened', entityType: 'site_visit', entityId: visit.id, projectId: page.projectId, newValue: { pageId: page.id }, requestId: meta.requestId });
    }
  });

  const audience = page.audience as Parameters<typeof actionsFor>[0];
  const own = new Set(mine.map((entry) => entry.id));
  // Where files may be added the page says how many this person has added (the clerk must have one before verifying), and the contractor's
  // page carries the conversation on each instruction, so a consultant's answer shows beside their question.
  const photos = new Map<string, number>();
  const threads = new Map<string, { id: string; kind: string; body: string; fromYou: boolean; createdAt: Date }[]>();
  for (const row of instructionRows.filter((entry) => entry.status !== 'draft')) {
    const offered = actionsFor(audience, row.status);
    if (offered.includes('add_photo') || offered.includes('add_file')) photos.set(row.id, await countAttachmentsUploadedBy(page.projectId, 'instruction', row.id, recipient.userId));
    if (offered.includes('reply')) {
      const responses = await listInstructionResponses(actor, page.projectId, row.id);
      threads.set(row.id, responses.map((entry) => ({ id: entry.id, kind: entry.kind, body: entry.body, fromYou: entry.authorUserId === recipient.userId, createdAt: entry.createdAt })));
    }
  }
  return {
    state: 'valid',
    contactName: recipient.fullName,
    audience: page.audience,
    expiresAt: page.expiresAt,
    project: { name: visit.projectName, reference: visit.projectReference },
    inspection: { id: visit.id, reference: visit.reference, purpose: visit.purpose, status: visit.status },
    instructions: instructionRows
      .filter((row) => row.status !== 'draft')
      .map((row) => ({ id: row.id, reference: row.reference, title: row.title, body: row.body, status: row.status, statusLabel: INSTRUCTION_STATUS_LABEL[row.status as keyof typeof INSTRUCTION_STATUS_LABEL] ?? row.status, dueDate: row.dueDate ?? null, actions: actionsFor(audience, row.status).filter((action) => action !== 'suggest'), photoCount: photos.get(row.id) ?? 0, thread: threads.get(row.id) ?? [] })),
    suggestions: suggestionRows.filter((row) => !own.has(row.id)).map((row) => ({ id: row.id, reference: row.reference, description: row.description, status: row.status, decisionReason: row.decisionReason ?? null, createdAt: row.createdAt })),
    yourSuggestions: mine,
  };
}

/** The printed inspection for what this person's side may read: the same sheet the app prints, drawn for the guest as a member. */
export async function pagePdf(token: string, now = new Date()): Promise<{ buffer: Buffer; filename: string }> {
  const found = await resolve(token, now);
  if (found?.state !== 'valid') throw new NotFoundError('This page is not valid');
  return inspectionPdf(asActor(found.recipient), found.page.projectId, found.page.siteVisitId);
}

/* ------------------------------ proving it is them ------------------------------ */

const maskEmail = (email: string): string => {
  const [name = '', domain = ''] = email.split('@');
  return `${name.slice(0, 1)}***@${domain}`;
};

function codeEmail(name: string, projectName: string, code: string) {
  const first = name.trim().split(/\s+/)[0] ?? '';
  const text = [
    first ? `Hello ${first},` : 'Hello,',
    '',
    `Your code to use your inspection page on ${projectName} is ${code}.`,
    `It works for ${CODE_MINUTES} minutes. If you did not ask for it, you can ignore this email: nothing happens without the code.`,
    '',
    '--',
    'Pleng Project Control',
  ].join('\n');
  return { subject: `Your code: ${code}`, text, html: `<p>${text.split('\n').join('<br>')}</p>` };
}

/** Emails a six-digit code to the person the page was made for. Answers the same for a token that is not ours. At most three an hour. */
export async function sendCode(token: string, meta: RequestMeta, now = new Date(), sender: EmailSender = getEmailSender()): Promise<{ sentTo: string; devCode?: string }> {
  const found = await resolve(token, now);
  if (!found) return { sentTo: 'your email address' };
  const { page, recipient, visit } = await resolveForAction(token, now);
  if ((await repo.countCodesSince(page.id, new Date(now.getTime() - 3_600_000))) >= CODES_PER_HOUR) {
    throw new AppError('RATE_LIMITED', 'A code was sent a few minutes ago. Check your email, or wait a little before asking for another.', 429);
  }
  if (!(await isEmailEnabled())) throw new ConflictError('Email is switched off at the moment, so a code cannot be sent. Contact your PLENG project manager.');
  const code = newCode();
  await repo.insertCode({ pageId: page.id, codeHash: hashCode(page.id, code), expiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000) });
  const result = await sender.send({ to: recipient.email, toName: recipient.fullName, ...codeEmail(recipient.fullName, visit.projectName, code) });
  // LOCAL DEVELOPMENT ONLY: with no mail service set up, the code is logged and handed back so a demo can go on. Never in production or tests.
  if (result.kind === 'skipped' && env.NODE_ENV === 'development') {
    logger.warn({ pageId: page.id, code }, 'DEV ONLY: no mail service is set up, so the guest page code is shown instead of emailed');
    await withTransaction((tx) => recordAudit(tx, { actorUserId: recipient.userId, action: 'guest_page.code_sent', entityType: 'site_visit', entityId: visit.id, projectId: page.projectId, newValue: { pageId: page.id, devMode: true }, requestId: meta.requestId }));
    return { sentTo: maskEmail(recipient.email), devCode: code };
  }
  if (result.kind !== 'sent') {
    logger.warn({ pageId: page.id, result: result.kind }, 'The guest page code email was not sent');
    throw new ConflictError('We could not send the code just now. Please try again in a few minutes, or contact your PLENG project manager.');
  }
  await withTransaction((tx) => recordAudit(tx, { actorUserId: recipient.userId, action: 'guest_page.code_sent', entityType: 'site_visit', entityId: visit.id, projectId: page.projectId, newValue: { pageId: page.id }, requestId: meta.requestId }));
  return { sentTo: maskEmail(recipient.email) };
}

/** Checks the code the person typed. The right one gives a pass for an hour; a wrong one counts, and five wrong tries lock that code. */
export async function verifyCode(token: string, code: string, meta: RequestMeta, now = new Date()): Promise<{ pass: string; expiresAt: Date }> {
  const { page, recipient, visit } = await resolveForAction(token, now);
  const stored = await repo.latestUnusedCode(page.id);
  if (!stored || stored.expiresAt.getTime() <= now.getTime()) throw new ValidationError('That code has run out. Ask for a new one.');
  if (stored.attempts >= CODE_MAX_ATTEMPTS) throw new ValidationError('Too many wrong tries. Ask for a new code.');
  if (!sameText(stored.codeHash, hashCode(page.id, code))) {
    await repo.addWrongTry(stored.id);
    const left = CODE_MAX_ATTEMPTS - stored.attempts - 1;
    throw new ValidationError(left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'That code is not right. Ask for a new code.');
  }
  if (!(await repo.useCode(stored.id, now))) throw new ValidationError('That code has already been used. Ask for a new one.');
  const expiresAt = new Date(now.getTime() + PASS_MINUTES * 60_000);
  await withTransaction((tx) => recordAudit(tx, { actorUserId: recipient.userId, action: 'guest_page.verified', entityType: 'site_visit', entityId: visit.id, projectId: page.projectId, newValue: { pageId: page.id }, requestId: meta.requestId }));
  return { pass: signPass(page.id, expiresAt), expiresAt };
}

/* ------------------------------ acting through the page ------------------------------ */

/** Everything an action needs: the page still works, the pass is for this page and has not run out, and who the person is. */
async function actionContext(token: string, pass: string | undefined, now: Date) {
  const found = await resolveForAction(token, now);
  const proof = readPass(pass, now);
  if (proof?.linkId !== found.page.id) throw new ForbiddenError('Confirm it is you first, with the code we email you.');
  return { ...found, actor: asActor(found.recipient) };
}

/** The instruction must be on this page's inspection, and visible to this person, or it is "not found". */
async function instructionOnPage(actor: AuthContext, page: repo.GuestPageRow, instructionId: string) {
  const list = await listInstructions(actor, page.projectId, { siteVisitId: page.siteVisitId, ...PAGE_SIZE } as Parameters<typeof listInstructions>[2]);
  const instruction = list.find((row) => row.id === instructionId);
  if (!instruction) throw new NotFoundError('That instruction is not on this page');
  return instruction;
}

/**
 * Does what the guest asked, by the same code the app uses, so every rule (state, permission, notification, audit) is the app's own.
 * - report_done: the contractor says the work on an instruction is done. It becomes "submitted for verification" and is shown as such on the
 *   inspection page. It is never closed here: the clerk of works and the project manager verify.
 * - suggest: a suggestion for this inspection, for PLENG only until the project manager decides it.
 * - verify / send_back: the clerk of works checks work the contractor reported done. Verifying needs their photo and a note (the app's own
 *   rule, enforced by the same code); sending back needs a reason. The project manager still closes the instruction.
 */
export async function performAction(token: string, pass: string | undefined, input: ActionInput, meta: RequestMeta, now = new Date()) {
  const { page, actor } = await actionContext(token, pass, now);
  const via = { ...meta, channel: 'guest_page' as const };
  const audience = page.audience as Parameters<typeof actionsFor>[0];

  if (input.action === 'suggest') {
    if ((await repo.countSuggestionsSince(page.id, new Date(now.getTime() - 86_400_000))) >= SUGGESTIONS_PER_DAY) {
      throw new AppError('RATE_LIMITED', 'You have sent a lot of suggestions today. Please wait a day or speak to your project manager.', 429);
    }
    const suggestion = await createSuggestion(actor, page.projectId, { siteVisitId: page.siteVisitId, description: input.description, ...(input.locationText ? { locationText: input.locationText } : {}) } as Parameters<typeof createSuggestion>[2], meta, { pageId: page.id });
    return { done: 'suggest' as const, reference: suggestion.reference, id: suggestion.id };
  }

  const instruction = await instructionOnPage(actor, page, input.instructionId);
  if (input.action === 'verify' || input.action === 'send_back') {
    if (!actionsFor(audience, instruction.status).includes(input.action)) throw new ConflictError('This instruction is not waiting for you to check it.');
    await transitionInstruction(actor, page.projectId, instruction.id, { to: input.action === 'verify' ? 'site_verified' : 'acknowledged', comment: input.note }, via);
    return { done: input.action, reference: instruction.reference };
  }
  if (input.action === 'reply') {
    if (!actionsFor(audience, instruction.status).includes('reply')) throw new ConflictError('This instruction no longer takes replies.');
    await addInstructionResponse(actor, page.projectId, instruction.id, { kind: input.kind === 'question' ? 'clarification_request' : 'response', body: input.text }, via);
    return { done: 'reply' as const, reference: instruction.reference };
  }
  if (!actionsFor(audience, instruction.status).includes('report_done')) throw new ConflictError('Work cannot be reported on this instruction now.');
  await transitionInstruction(actor, page.projectId, instruction.id, { to: 'submitted_for_verification', comment: input.note }, via);
  if (input.note) await addInstructionResponse(actor, page.projectId, instruction.id, { kind: 'response', body: input.note }, via).catch(() => undefined);
  return { done: 'report_done' as const, reference: instruction.reference };
}

/* ------------------------------ photos and documents ------------------------------ */

/**
 * Step 1 of 2 for a file. It goes to the system as an ordinary attachment, by the app's own upload code, so the app's file rules apply
 * (types, sizes, who may see it). Where it may go depends on who the guest is:
 * - an instruction on this inspection, where this person may add files (the contractor while the work is theirs; the clerk of works once it
 *   was reported done);
 * - a suggestion this person sent through this page, until the project manager decides it (the client, beneficiary and the others).
 */
export async function registerFile(token: string, pass: string | undefined, input: FileInput, meta: RequestMeta, now = new Date()) {
  const { page, actor } = await actionContext(token, pass, now);
  const audience = page.audience as Parameters<typeof actionsFor>[0];
  let target: { entityType: 'instruction' | 'suggestion'; entityId: string };
  if (input.instructionId) {
    const instruction = await instructionOnPage(actor, page, input.instructionId);
    const offered = actionsFor(audience, instruction.status);
    if (!offered.includes('add_file') && !offered.includes('add_photo')) throw new ConflictError('Files cannot be added to this instruction now.');
    target = { entityType: 'instruction', entityId: instruction.id };
  } else {
    const own = await repo.suggestionsFromPage(page.id);
    if (!own.some((entry) => entry.id === input.suggestionId)) throw new NotFoundError('That suggestion is not yours');
    target = { entityType: 'suggestion', entityId: input.suggestionId! };
  }
  const checked = registerAttachmentBody.safeParse({ ...target, filename: input.filename, mimeType: input.mimeType, sizeBytes: input.sizeBytes, kind: 'evidence', ...(input.clientId ? { clientId: input.clientId } : {}), ...(input.caption ? { caption: input.caption } : {}) });
  if (!checked.success) throw new ValidationError(checked.error.issues[0]?.message ?? 'That file cannot be added', checked.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })));
  return registerAttachment(actor, page.projectId, checked.data, { requestId: meta.requestId, channel: 'guest_page' });
}

/** Step 2 of 2: checks the bytes arrived. Only the person who registered the file can confirm it, so this reaches no one else's file. */
export async function confirmFile(token: string, pass: string | undefined, attachmentId: string, meta: RequestMeta, now = new Date()) {
  const { page, actor } = await actionContext(token, pass, now);
  return confirmAttachment(actor, page.projectId, attachmentId, { requestId: meta.requestId, channel: 'guest_page' });
}
