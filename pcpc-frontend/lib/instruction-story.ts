import type { InstructionRights } from '@/lib/instruction-waiting';
import type { AuditEntry } from '@/types/view';

export interface NextStep {
  /** 'you' = it is this person's turn; 'waiting' = someone else's; 'done' = nothing more happens. */
  tone: 'you' | 'waiting' | 'done';
  headline: string;
  detail?: string;
}

const CHECKABLE = ['acknowledged', 'reopened', 'in_progress', 'submitted_for_verification'];

/**
 * What happens next with an instruction, in words, for THIS person: whose turn it is and what the turn is. It follows the same steps as
 * the panel and the "waiting on you" mark: acknowledge the set, the clerk of works checks the work at the next visit, the project manager closes it.
 */
export function nextStep(status: string, rights: InstructionRights): NextStep {
  if (status === 'draft') {
    return rights.issue
      ? { tone: 'you', headline: 'Your turn: issue it', detail: 'It is issued to the contractor with the other instructions from this inspection, when the inspection is closed.' }
      : { tone: 'waiting', headline: 'Waiting to be issued', detail: 'It is still being written.' };
  }
  if (status === 'issued') {
    return rights.acknowledge
      ? { tone: 'you', headline: 'Your turn: acknowledge it', detail: 'Acknowledge all the instructions from this inspection at once.' }
      : { tone: 'waiting', headline: 'Waiting for the contractor to acknowledge it' };
  }
  if (status === 'in_progress' && rights.respond) {
    return { tone: 'you', headline: 'Your turn: send the finished work', detail: 'This was marked in progress under the old process. Describe what was done.' };
  }
  if (CHECKABLE.includes(status)) {
    if (rights.verifySite) return { tone: 'you', headline: 'Your turn: check the work on site', detail: 'Attach your own photograph, say what you checked, then verify it. Say "Not started" or "Partly done" in the visit follow-up if it is not finished.' };
    if (rights.verify) return { tone: 'waiting', headline: 'Waiting for the clerk of works to check the work', detail: 'If the project has no clerk of works, you can verify and close it yourself.' };
    if (rights.respond) return { tone: 'waiting', headline: 'The work is being done and will be checked on site', detail: 'You have nothing to press. Reply below if the cost, the time or the instruction itself needs to change.' };
    return { tone: 'waiting', headline: 'Acknowledged. The work will be checked at the next site visit' };
  }
  if (status === 'site_verified') {
    return rights.verify ? { tone: 'you', headline: 'Your turn: verify and close it', detail: 'The clerk of works has verified it on site.' } : { tone: 'waiting', headline: 'Verified on site. Waiting for the project manager to close it' };
  }
  if (status === 'paused' || status === 'on_hold') return { tone: 'waiting', headline: 'Paused. Work resumes when PLENG resumes it' };
  if (status === 'completed') return { tone: 'done', headline: 'Closed. The work was verified' };
  if (status === 'withdrawn') return { tone: 'done', headline: 'Withdrawn. Nothing more is needed' };
  return { tone: 'waiting', headline: 'In progress' };
}

const ACTION_WORDS: Record<string, string> = {
  'instruction.created': 'Drafted',
  'instruction.draft_updated': 'Draft edited',
  'instruction.issued': 'Issued to the contractor',
  'instruction.acknowledged': 'Acknowledged by the contractor',
  'instruction.amended': 'Edited',
  'instruction.in_progress': 'Marked in progress',
  'instruction.submitted_for_verification': 'Finished work sent in',
  'instruction.site_verified': 'Checked on site and verified',
  'instruction.completed': 'Verified and closed',
  'instruction.reopened': 'Reopened',
  'instruction.withdrawn': 'Withdrawn',
  'instruction.paused': 'Paused',
  'instruction.follow_up_issued': 'Follow-up instruction issued',
  'instruction.followup_recorded': 'Checked at a site visit',
  'instruction.reply_added': 'Contractor reply',
  'instruction.reply_decided': 'Reply answered',
  'instruction.response_added': 'Note or question added',
};

/** One line of "What happened" in plain words. Work sent back to the contractor reads as that, not as "acknowledged" again. */
export function historyTitle(entry: Pick<AuditEntry, 'action' | 'previousStatus' | 'newStatus'>): string {
  const sentBack = (entry.action === 'instruction.acknowledged' || entry.action === 'instruction.in_progress') && ['submitted_for_verification', 'site_verified'].includes(entry.previousStatus ?? '');
  if (sentBack) return 'Sent back to the contractor';
  const known = ACTION_WORDS[entry.action];
  if (known) return known;
  const text = entry.action.replace(/^instruction\./, '').replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
