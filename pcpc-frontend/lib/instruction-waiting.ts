import type { InstructionStatus } from '@/types/api';

/** What a person may do with instructions, by permission. */
export interface InstructionRights {
  issue: boolean;
  acknowledge: boolean;
  respond: boolean;
  verifySite: boolean;
  verify: boolean;
}

/**
 * What is waiting on THIS person for an instruction, in words ("Acknowledge it"), or null when nothing is. It follows the same steps as the
 * instruction panel: the contractor acknowledges the set; the clerk of works checks the work on site; the project manager verifies and closes.
 */
export function waitingForYou(status: InstructionStatus, rights: InstructionRights): string | null {
  if (status === 'draft' && rights.issue) return 'Issue it';
  if (status === 'issued' && rights.acknowledge) return 'Acknowledge it';
  // The old step, only for work that was already marked in progress.
  if (status === 'in_progress' && rights.respond) return 'Do the work and submit it';
  const checkable = status === 'acknowledged' || status === 'reopened' || status === 'in_progress' || status === 'submitted_for_verification';
  if (checkable && rights.verifySite) return 'Check the work on site';
  if (status === 'site_verified' && rights.verify) return 'Verify and close it';
  if (checkable && rights.verify && !rights.verifySite) return 'Verify and close it';
  return null;
}
