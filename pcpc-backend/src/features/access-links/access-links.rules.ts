// WHEN an email link works, and for whom. Pure functions, so the rule is easy to test and to change.

/** After the PM closes an instruction its links keep opening it, read-only, for this long. */
export const READ_ONLY_DAYS_AFTER_CLOSE = 90;
const DAY_MS = 86_400_000;

/** The people who may be reached by email alone, without ever signing in. PLENG staff are not among them. */
export const EMAIL_ONLY_ROLES: readonly string[] = ['contractor_representative', 'client_representative', 'beneficiary_representative'];

/** An instruction is closed when it is completed or withdrawn; reopening it makes the links work again. */
export const CLOSED_STATUSES: readonly string[] = ['completed', 'withdrawn'];

export type LinkState = 'valid' | 'revoked' | 'expired';

export interface LinkFacts {
  revokedAt: Date | null;
  /** The instruction's status now. */
  instructionStatus: string;
  /** When the instruction last changed: for a closed one, this is when it was closed. */
  instructionUpdatedAt: Date;
  now: Date;
}

/**
 * While the instruction is open a link works until it is revoked. Once the instruction is closed it works for 90 more days, then expires.
 * Revoked wins over expired, so a withdrawn link says "withdrawn" however old it is.
 */
export function linkState(facts: LinkFacts): LinkState {
  if (facts.revokedAt) return 'revoked';
  if (CLOSED_STATUSES.includes(facts.instructionStatus)) {
    const lastDay = facts.instructionUpdatedAt.getTime() + READ_ONLY_DAYS_AFTER_CLOSE * DAY_MS;
    if (facts.now.getTime() >= lastDay) return 'expired';
  }
  return 'valid';
}

/** A person who opens a link is recorded in the audit trail the first time and then at most once an hour (a refresh is not an event). */
export const OPEN_AUDIT_GAP_MS = 3_600_000;
/** A request for a new link tells the project manager at most once a day per link. */
export const RENEWAL_REQUEST_GAP_MS = 86_400_000;

/* ------------------------------ acting through a link ------------------------------ */

/** A link can be used to act (not just read) for this long after it was made; after that, the person asks for a new one. */
export const ACTION_WINDOW_DAYS = 90;
export const CODE_MINUTES = 10;
export const CODE_MAX_ATTEMPTS = 5;
export const CODES_PER_HOUR = 3;
/** After the right code, the person may act for this long. */
export const PASS_MINUTES = 60;

export const LINK_ACTIONS = ['acknowledge', 'start_work', 'submit_work', 'ask_question', 'respond'] as const;
export type LinkAction = (typeof LINK_ACTIONS)[number];

const NO_RESPONSES: readonly string[] = ['draft', 'withdrawn', 'completed'];

/** Which actions the page offers: what the instruction's state allows, for what the person's role may do (the app's own rules). */
export function actionsFor(facts: { status: string; canAcknowledge: boolean; canRespond: boolean }): LinkAction[] {
  const out: LinkAction[] = [];
  if (facts.status === 'issued' && facts.canAcknowledge) out.push('acknowledge');
  if (['acknowledged', 'reopened'].includes(facts.status) && facts.canRespond) out.push('start_work');
  if (facts.status === 'in_progress' && facts.canRespond) out.push('submit_work');
  if (!NO_RESPONSES.includes(facts.status) && facts.canRespond) out.push('ask_question', 'respond');
  return out;
}

/** Why a link that still opens cannot be used to act, in words for the person; null when it can. */
export function actionBlock(facts: { linkCreatedAt: Date; instructionStatus: string; now: Date }): string | null {
  if (CLOSED_STATUSES.includes(facts.instructionStatus)) return 'This instruction is closed, so nothing more can be done from this link.';
  if (facts.now.getTime() >= facts.linkCreatedAt.getTime() + ACTION_WINDOW_DAYS * DAY_MS) return 'This link is more than 90 days old, so it can no longer be used to act. Ask your project manager for a new one.';
  return null;
}
