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
 * instruction panel: the contractor acknowledges, works and submits; the clerk of works verifies on site; the project manager verifies and closes.
 */
export function waitingForYou(status: InstructionStatus, rights: InstructionRights): string | null {
  if (status === 'draft' && rights.issue) return 'Issue it';
  if (status === 'issued' && rights.acknowledge) return 'Acknowledge it';
  if ((status === 'acknowledged' || status === 'in_progress' || status === 'reopened') && rights.respond) return status === 'acknowledged' ? 'Start the work' : 'Do the work and submit it';
  if (status === 'submitted_for_verification' && rights.verifySite) return 'Verify the work on site';
  if (status === 'site_verified' && rights.verify) return 'Verify and close it';
  if (status === 'submitted_for_verification' && rights.verify && !rights.verifySite) return 'Verify and close it';
  return null;
}
