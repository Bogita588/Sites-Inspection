// PROVISIONAL. Not approved PLENG policy. Edit this file to change the instruction workflow.
// Each entry: from-status -> to-status: permission needed.
// Overdue is NOT a status. It is computed from the due date.
import type { PermissionKey } from '../../database/seeds/config/permissions.catalog.js';
import type { InstructionStatus } from '../../shared/constants/database.js';
import type { WorkflowConfig } from '../../shared/workflow/state-machine.js';

export const INSTRUCTION_WORKFLOW: WorkflowConfig<InstructionStatus, PermissionKey> = {
  initial: 'draft',
  transitions: {
    draft: { issued: 'instruction:issue', withdrawn: 'instruction:create' },
    issued: { acknowledged: 'instruction:acknowledge', on_hold: 'instruction:issue', withdrawn: 'instruction:issue' },
    acknowledged: { in_progress: 'instruction:respond', on_hold: 'instruction:issue', withdrawn: 'instruction:issue' },
    in_progress: { submitted_for_verification: 'instruction:respond', on_hold: 'instruction:issue', withdrawn: 'instruction:issue' },
    // Evidence is not verification: only a verifier can complete, or send it back.
    submitted_for_verification: { completed: 'instruction:verify', in_progress: 'instruction:verify' },
    // Reopening keeps the earlier completion in the audit history.
    completed: { reopened: 'instruction:verify' },
    reopened: { in_progress: 'instruction:respond', withdrawn: 'instruction:issue' },
    on_hold: { in_progress: 'instruction:issue', withdrawn: 'instruction:issue' },
    withdrawn: {},
  },
};
