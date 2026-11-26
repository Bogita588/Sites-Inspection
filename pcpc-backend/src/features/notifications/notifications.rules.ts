// WHO is told WHAT. Edit this file to change a rule; no service logic changes.
// The person who did the thing is never told about their own action, and a draft is never announced.

export type Audience =
  /** The contractor's people on the project (only the assigned organisation's, when the instruction names one). */
  | 'contractor'
  | 'project_manager'
  /** The clerk of works if the project has one, otherwise the project manager. */
  | 'verifier'
  /** The person who issued the instruction (or wrote it, if issued by no one yet). */
  | 'issuer';

export const INSTRUCTION_EVENTS = [
  'instruction.issued',
  'instruction.follow_up_issued',
  'instruction.amended',
  'instruction.acknowledged',
  'instruction.clarification_requested',
  'instruction.clarification_replied',
  /** The contractor declined the instruction, with a reason. Told to the person who wrote it and the project manager. */
  'instruction.declined',
  'instruction.submitted',
  'instruction.site_verified',
  'instruction.sent_back',
  'instruction.completed',
  /** An issued instruction was withdrawn, with a reason. The contractor still sees it, marked withdrawn. */
  'instruction.withdrawn',
  /** A contact whose email link no longer works asks for a new one (told to the project manager). */
  'instruction.link_requested',
  /** The project manager sent a contact a fresh link (told to that contact; the people it goes to are named by the sender). */
  'instruction.link_renewed',
  /** The email prepared for the contractor was not confirmed as sent after a day (told to the person who prepared it and the project manager). */
  'instruction.email_unconfirmed',
  /** The contractor made a reply (cost, time, information, revision). Told to the people it is directed to; they are named by the reply. */
  'instruction.reply_directed',
  /** A reviewer answered a reply. Told to the contractor who made it. */
  'instruction.reply_answered',
] as const;
export type InstructionEvent = (typeof INSTRUCTION_EVENTS)[number];

interface Rule {
  audience: readonly Audience[];
  /** The headline, given the instruction's reference (for example "INS-0012"). */
  title: (reference: string) => string;
}

export const INSTRUCTION_RULES: Record<InstructionEvent, Rule> = {
  'instruction.issued': { audience: ['contractor', 'project_manager'], title: (r) => `${r} issued` },
  'instruction.follow_up_issued': { audience: ['contractor', 'project_manager'], title: (r) => `${r} issued as a follow-up` },
  'instruction.amended': { audience: ['contractor', 'project_manager'], title: (r) => `${r} was edited` },
  'instruction.acknowledged': { audience: ['issuer', 'project_manager'], title: (r) => `${r} acknowledged by the contractor` },
  'instruction.clarification_requested': { audience: ['issuer', 'project_manager'], title: (r) => `${r}: the contractor asks a question` },
  'instruction.declined': { audience: ['issuer', 'project_manager'], title: (r) => `${r}: the contractor declines` },
  'instruction.clarification_replied': { audience: ['contractor'], title: (r) => `${r}: answer to the contractor's question` },
  'instruction.submitted': { audience: ['verifier', 'issuer'], title: (r) => `${r} submitted for verification` },
  'instruction.site_verified': { audience: ['project_manager', 'issuer'], title: (r) => `${r} verified on site` },
  'instruction.sent_back': { audience: ['contractor', 'issuer'], title: (r) => `${r} sent back for correction` },
  'instruction.completed': { audience: ['contractor', 'issuer'], title: (r) => `${r} completed` },
  'instruction.withdrawn': { audience: ['contractor', 'issuer'], title: (r) => `${r} was withdrawn` },
  'instruction.link_requested': { audience: ['project_manager'], title: (r) => `${r}: a contact asks for a new link` },
  'instruction.link_renewed': { audience: [], title: (r) => `${r}: your new link` },
  'instruction.email_unconfirmed': { audience: [], title: (r) => `${r}: the email to the contractor is not confirmed as sent` },
  'instruction.reply_directed': { audience: [], title: (r) => `${r}: a reply waits for your answer` },
  'instruction.reply_answered': { audience: [], title: (r) => `${r}: your reply was answered` },
};

/**
 * Which of an event's audience is also EMAILED. An event not listed emails all its audience. Everyone named in a rule still gets the bell
 * notice; email is kept for what is a record or cannot wait (see claude/notifications-design.md). Edits, acknowledgements and completions
 * are bell only; an instruction issued on an inspection is bell only too, because the closing email carries it.
 */
export const INSTRUCTION_EMAIL: Partial<Record<InstructionEvent, 'none' | readonly Audience[]>> = {
  'instruction.issued': ['project_manager', 'contractor'],
  'instruction.amended': 'none',
  'instruction.acknowledged': 'none',
  'instruction.completed': 'none',
  'instruction.submitted': ['verifier'],
  'instruction.site_verified': ['project_manager'],
  'instruction.sent_back': ['contractor'],
  'instruction.withdrawn': ['contractor'],
};

/** How each category is named where a person switches it on or off. */
export const CATEGORY_LABELS = { instruction: 'Instruction updates', suggestion: 'Client suggestions', project: 'Project updates', inspection: 'Inspections', report: 'Weekly reports' } as const;

export const PROJECT_EVENTS = ['project.phase_changed'] as const;
export type ProjectEvent = (typeof PROJECT_EVENTS)[number];

export const SUGGESTION_EVENTS = ['suggestion.raised', 'suggestion.accepted', 'suggestion.noted', 'suggestion.declined', 'suggestion.assigned'] as const;
export type SuggestionEvent = (typeof SUGGESTION_EVENTS)[number];

/** A raised suggestion goes to the project manager, who decides; a decision goes back to the person who wrote it. */
export const SUGGESTION_RULES: Record<SuggestionEvent, { audience: 'project_manager' | 'recorder' | 'writer'; title: (reference: string) => string }> = {
  'suggestion.raised': { audience: 'project_manager', title: (r) => `${r}: a new client suggestion` },
  'suggestion.accepted': { audience: 'recorder', title: (r) => `${r} accepted` },
  'suggestion.noted': { audience: 'recorder', title: (r) => `${r} noted` },
  'suggestion.declined': { audience: 'recorder', title: (r) => `${r} declined` },
  'suggestion.assigned': { audience: 'writer', title: (r) => `${r}: write the instruction` },
};

/**
 * The people who read by email alone (a contractor, client or beneficiary representative who has never signed in) are not emailed automatically
 * when an instruction is issued: the person who issues it prepares the email in their own mail app and confirms it (see instruction-emails).
 * Their in-app notice stays. Representatives with an account are emailed by the platform, like everyone else.
 */
export const PREPARED_EMAIL_EVENTS: readonly InstructionEvent[] = ['instruction.issued', 'instruction.follow_up_issued'];
export const EXTERNAL_CONTACT_ROLES: readonly string[] = ['contractor_representative', 'client_representative', 'beneficiary_representative'];

/** What happens to an inspection that people are emailed about: planned, cancelled, or closed. */
export const INSPECTION_EVENTS = ['inspection.scheduled', 'inspection.cancelled', 'inspection.closed'] as const;
export type InspectionEvent = (typeof INSPECTION_EVENTS)[number];

/** The people who work on a project day to day: told about every inspection. The Project Lead is told too (see notifyInspection). */
export const INSPECTION_TEAM_ROLES = ['project_manager', 'consultant', 'clerk_of_works', 'contractor_representative'] as const;
/** The client side, who get the closing email only when the project manager has switched that on. */
export const CLIENT_SIDE_ROLES = ['client_representative', 'beneficiary_representative'] as const;

/**
 * Weekly and special reports: a request is made (told to the clerk of works or contractor it is asked from), a report is sent (told to the
 * project managers), returned or signed off (told to the person who wrote it). A sign-off is bell only; the rest are also emailed.
 */
export const REPORT_EVENTS = ['report.requested', 'report.submitted', 'report.returned', 'report.signed_off'] as const;
export type ReportEvent = (typeof REPORT_EVENTS)[number];

export const REPORT_RULES: Record<ReportEvent, { title: (what: string) => string; email: boolean }> = {
  'report.requested': { title: (what) => `Report due: ${what}`, email: true },
  'report.submitted': { title: (what) => `${what} sent for review`, email: true },
  'report.returned': { title: (what) => `${what} returned to you`, email: true },
  'report.signed_off': { title: (what) => `${what} signed off`, email: false },
};
