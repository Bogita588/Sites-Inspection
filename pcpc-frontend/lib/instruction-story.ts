import type { InstructionRights } from '@/lib/instruction-waiting';
import type { AuditEntry } from '@/types/view';

export interface NextStep {
  /** 'you' = it is this person's turn; 'waiting' = someone else's; 'done' = nothing more happens. */
  tone: 'you' | 'waiting' | 'done';
  headline: string;
  detail?: string;
}

const CHECKABLE = ['issued', 'acknowledged', 'reopened', 'in_progress', 'submitted_for_verification'];

/**
 * What happens next with an instruction, in words, for THIS person: whose turn it is and what the turn is. It follows the same steps as
 * the panel and the "waiting on you" mark: it is in force when issued, the clerk of works checks the work at the next visit, the project manager closes it.
 */
export function nextStep(status: string, rights: InstructionRights, ask?: { kind: 'clarification_request' | 'decline'; mine: boolean } | null): NextStep {
  if (ask && !['draft', 'completed', 'withdrawn'].includes(status)) {
    const declined = ask.kind === 'decline';
    if (ask.mine) return { tone: 'you', headline: declined ? 'Your turn: the contractor declined' : 'Your turn: answer the contractor’s question', detail: declined ? 'Amend the instruction to answer the reason, or withdraw it. The instruction stays in force until you do.' : 'Reply below, or amend the instruction. The contractor is told.' };
    if (rights.respond) return { tone: 'waiting', headline: declined ? 'You declined. Waiting for PLENG' : 'You asked. Waiting for PLENG to answer', detail: 'The instruction stays in force while you wait.' };
    return { tone: 'waiting', headline: declined ? 'The contractor declined. Waiting for the writer to answer' : 'The contractor asked a question. Waiting for the writer to answer' };
  }
  if (status === 'draft') {
    return rights.issue
      ? { tone: 'you', headline: 'Your turn: issue it', detail: 'The contractor cannot see it until it is issued. Issue it now, or when the inspection is closed.' }
      : { tone: 'waiting', headline: 'Waiting to be issued', detail: 'It is still being written.' };
  }
  if (status === 'in_progress' && rights.respond) {
    return { tone: 'you', headline: 'Your turn: send the finished work', detail: 'This was marked in progress under the old process. Describe what was done.' };
  }
  if (rights.respond && !rights.verifySite && !rights.verify) {
    if (status === 'issued') return { tone: 'you', headline: 'Your turn: answer the instruction', detail: 'Acknowledge it, ask for more information, or decline it with a reason. It stays in force while you decide.' };
    if (status === 'acknowledged' || status === 'reopened') return { tone: 'you', headline: 'Your turn: do the work and report it', detail: 'Say what was done, add your photos, then press Work complete.' };
  }
  if (CHECKABLE.includes(status)) {
    if (rights.verifySite) return { tone: 'you', headline: 'Your turn: check the work on site', detail: 'Attach your own photograph, say what you checked, then verify it. Say "Not started" or "Partly done" in the visit follow-up if it is not finished.' };
    if (rights.verify) return { tone: 'waiting', headline: 'Waiting for the clerk of works to check the work', detail: 'If the project has no clerk of works, you can verify and close it yourself.' };
    if (rights.respond) return { tone: 'waiting', headline: 'The work is being done and will be checked on site', detail: 'You have nothing to press. Reply below if the cost, the time or the instruction itself needs to change.' };
    return { tone: 'waiting', headline: 'Issued. The work will be checked at the next site visit' };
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
  'instruction.acknowledged': 'Acknowledged by the contractor (earlier process)',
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
  const sentBack = (entry.action === 'instruction.issued' || entry.action === 'instruction.acknowledged' || entry.action === 'instruction.in_progress') && ['submitted_for_verification', 'site_verified'].includes(entry.previousStatus ?? '');
  if (sentBack) return 'Sent back to the contractor';
  const known = ACTION_WORDS[entry.action];
  if (known) return known;
  const text = entry.action.replace(/^instruction\./, '').replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
