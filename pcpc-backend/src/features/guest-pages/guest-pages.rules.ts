// WHEN a guest page works, for whom, and what its holder may do. Pure functions, so every rule is easy to test and to change.
import { GUEST_PAGE_DAYS, type GuestAudience } from '../../shared/constants/database.js';

const DAY_MS = 86_400_000;

export type PageState = 'valid' | 'revoked' | 'expired';

/** Revoked wins over expired, so a withdrawn page always says "withdrawn". */
export function pageState(facts: { revokedAt: Date | null; expiresAt: Date; now: Date }): PageState {
  if (facts.revokedAt) return 'revoked';
  return facts.now.getTime() >= facts.expiresAt.getTime() ? 'expired' : 'valid';
}

/** A new page works for 60 days. */
export const newExpiry = (now: Date): Date => new Date(now.getTime() + GUEST_PAGE_DAYS * DAY_MS);

/** Extending adds 60 days to whichever is later, today or the current end, so extending early never loses time. */
export function extendedExpiry(current: Date, now: Date): Date {
  const from = Math.max(current.getTime(), now.getTime());
  return new Date(from + GUEST_PAGE_DAYS * DAY_MS);
}

const AUDIENCE_BY_ROLE: Record<string, GuestAudience> = {
  contractor_representative: 'contractor',
  client_representative: 'client',
  beneficiary_representative: 'beneficiary',
  clerk_of_works: 'clerk',
};

/** The outside parties are guests: the contractor, client, beneficiary and clerk of works. PLENG staff use the system, so they never get a page. */
export function audienceFor(roleKey: string | null): GuestAudience | null {
  return roleKey ? (AUDIENCE_BY_ROLE[roleKey] ?? null) : null;
}

export type GuestAction = 'report_done' | 'suggest' | 'verify' | 'send_back' | 'add_photo' | 'add_file' | 'reply';

/** Instructions that are the contractor's to do: in force, and not yet reported, closed or paused. */
const WORK_STATUSES: readonly string[] = ['issued', 'acknowledged', 'in_progress', 'reopened'];

/** An instruction in one of these states takes no more replies. */
const NO_REPLY_STATUSES: readonly string[] = ['draft', 'withdrawn', 'completed'];

/** What the page offers for one instruction. Everyone may suggest; only the contractor reports work, and only where it is theirs to do. Only the clerk of works checks it, once it was reported done. */
export function actionsFor(audience: GuestAudience, instructionStatus: string): GuestAction[] {
  const out: GuestAction[] = ['suggest'];
  if (audience === 'contractor') {
    if (WORK_STATUSES.includes(instructionStatus)) out.push('report_done', 'add_file');
    if (!NO_REPLY_STATUSES.includes(instructionStatus)) out.push('reply');
  }
  if (audience === 'clerk' && instructionStatus === 'submitted_for_verification') out.push('add_photo', 'verify', 'send_back');
  return out;
}

/** The code step: the same limits as the emailed instruction links. */
export const CODE_MINUTES = 10;
export const CODE_MAX_ATTEMPTS = 5;
export const CODES_PER_HOUR = 3;
/** After the right code, the person may act for this long. */
export const PASS_MINUTES = 60;
/** A person who opens the page is recorded in the audit trail the first time and then at most once an hour. */
export const OPEN_AUDIT_GAP_MS = 3_600_000;
/** The most suggestions one page may send in a day, so a leaked link cannot flood the project manager. */
export const SUGGESTIONS_PER_DAY = 20;
