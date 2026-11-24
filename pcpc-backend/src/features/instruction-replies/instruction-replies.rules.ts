import type { ReplyDecision, ReplyStatus, ReplyType } from '../../shared/constants/database.js';

export interface Member {
  userId: string;
  role: string;
  /** The discipline key of the person on this project (their own on the project, else their primary one). */
  disciplineKey: string | null;
}

export interface Reviewer {
  userId: string;
  required: boolean;
}

/** The design disciplines whose people judge a revision or a question about the instruction itself. */
const DESIGN_DISCIPLINES = ['architecture', 'civil_structural', 'services_engineering'];
/** Only people on PLENG's side (and the clerk of works, who drafts instructions) judge a reply. The contractor and the client never do. */
const JUDGING_ROLES = ['project_manager', 'consultant', 'clerk_of_works', 'main_consultant'];

/**
 * Who a reply is directed to, by what it is about. The drafter (when they are still on the project) judges what they wrote; the discipline
 * of the instruction judges a design question; the quantity surveyor judges a change of cost, and must agree to it; the project manager
 * sees every cost and time request. The project manager and the Project Lead can always answer, whoever it was directed to.
 */
export function routeReply(type: ReplyType, input: { drafterId: string; instructionDisciplineKey: string | null; members: Member[] }): Reviewer[] {
  const judges = input.members.filter((member) => JUDGING_ROLES.includes(member.role));
  const drafter = judges.find((member) => member.userId === input.drafterId);
  const managers = judges.filter((member) => member.role === 'project_manager');
  const pick = new Map<string, Reviewer>();
  const add = (userId: string, required = false) => {
    const existing = pick.get(userId);
    pick.set(userId, { userId, required: required || (existing?.required ?? false) });
  };

  if (type === 'revision' || type === 'information') {
    if (drafter) add(drafter.userId);
    if (input.instructionDisciplineKey && DESIGN_DISCIPLINES.includes(input.instructionDisciplineKey)) {
      for (const member of judges.filter((entry) => entry.disciplineKey === input.instructionDisciplineKey)) add(member.userId);
    }
  } else if (type === 'cost_change') {
    for (const member of judges.filter((entry) => entry.disciplineKey === 'quantity_surveying')) add(member.userId, true);
    for (const member of managers) add(member.userId);
  } else {
    for (const member of managers) add(member.userId);
    if (drafter) add(drafter.userId);
  }
  // Never leave a reply with nobody to answer it.
  if (pick.size === 0) for (const member of managers) add(member.userId);
  return [...pick.values()];
}

/**
 * Where a reply stands, from what its reviewers decided. Any "no" or "need more information" stands as it is; it is accepted only when
 * everyone required has accepted, and at least one person has.
 */
export function replyStatus(reviews: { required: boolean; decision: ReplyDecision | null }[]): ReplyStatus {
  if (reviews.some((review) => review.decision === 'declined')) return 'declined';
  if (reviews.some((review) => review.decision === 'needs_info')) return 'needs_info';
  const accepted = reviews.filter((review) => review.decision === 'accepted');
  const requiredPending = reviews.some((review) => review.required && review.decision !== 'accepted');
  return accepted.length > 0 && !requiredPending ? 'accepted' : 'pending';
}
