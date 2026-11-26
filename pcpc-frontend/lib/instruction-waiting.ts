import type { InstructionStatus } from '@/types/api';

/** What a person may do with instructions, by permission. */
export interface InstructionRights {
  issue: boolean;
  respond: boolean;
  verifySite: boolean;
  verify: boolean;
}

/**
 * What is waiting on THIS person for an instruction, in words ("Check the work on site"), or null when nothing is. It follows the same steps
 * as the instruction panel: an instruction is in force once issued; the contractor answers it and reports the work done; the clerk of works checks the work on site;
 * the project manager, or the consultant who wrote it, verifies and closes. Pass `verify` true for a consultant on an instruction they wrote.
 */
export function waitingForYou(status: InstructionStatus, rights: InstructionRights): string | null {
  if (status === 'draft' && rights.issue) return 'Issue it';
  // The contractor answers an issued instruction, then does the work and reports it done.
  if (rights.respond && !rights.verifySite && !rights.verify) {
    if (status === 'issued') return 'Answer the instruction';
    if (status === 'acknowledged' || status === 'in_progress' || status === 'reopened') return 'Do the work and report it';
  }
  // The old step, only for work that was already marked in progress.
  if (status === 'in_progress' && rights.respond) return 'Do the work and submit it';
  const checkable = status === 'issued' || status === 'acknowledged' || status === 'reopened' || status === 'in_progress' || status === 'submitted_for_verification';
  if (checkable && rights.verifySite) return 'Check the work on site';
  if (status === 'site_verified' && rights.verify) return 'Verify and close it';
  if (checkable && rights.verify && !rights.verifySite) return 'Verify and close it';
  return null;
}
