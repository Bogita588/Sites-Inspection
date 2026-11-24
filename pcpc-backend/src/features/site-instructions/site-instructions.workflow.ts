// PROVISIONAL. Not approved PLENG policy. Edit this file to change the instruction workflow.
// Each entry: from-status -> to-status: permission needed.
// Overdue is NOT a status. It is computed from the due date.
//
// Verification has two steps. The contractor submits finished work. The CLERK OF WORKS verifies it on site, with evidence
// (site_verified). The PROJECT MANAGER then verifies and closes it (completed). With no clerk of works on the project, the project
// manager verifies directly. Either of them can send the work back to the contractor, with a reason. Nobody else verifies.
import type { PermissionKey } from '../../database/seeds/config/permissions.catalog.js';
import type { InstructionStatus } from '../../shared/constants/database.js';
import type { WorkflowConfig } from '../../shared/workflow/state-machine.js';

export const INSTRUCTION_WORKFLOW: WorkflowConfig<InstructionStatus, PermissionKey> = {
  initial: 'draft',
  transitions: {
    draft: { issued: 'instruction:issue', withdrawn: 'instruction:create' },
    issued: { acknowledged: 'instruction:acknowledge', paused: 'instruction:issue', withdrawn: 'instruction:issue' },
    acknowledged: { in_progress: 'instruction:respond', paused: 'instruction:issue', withdrawn: 'instruction:issue' },
    in_progress: { submitted_for_verification: 'instruction:respond', paused: 'instruction:issue', withdrawn: 'instruction:issue' },
    // Evidence is not verification: only a verifier can move it on, or send it back. The service adds the finer rules.
    submitted_for_verification: { site_verified: 'instruction:verify_site', completed: 'instruction:verify', in_progress: 'instruction:verify_site', withdrawn: 'instruction:withdraw' },
    site_verified: { completed: 'instruction:verify', in_progress: 'instruction:verify', withdrawn: 'instruction:withdraw' },
    // Reopening keeps the earlier completion in the audit history.
    completed: { reopened: 'instruction:verify' },
    reopened: { in_progress: 'instruction:respond', withdrawn: 'instruction:issue' },
    paused: { in_progress: 'instruction:issue', withdrawn: 'instruction:issue' },
    // Old rows only: the seed converts 'on_hold' to 'paused'.
    on_hold: { paused: 'instruction:issue', in_progress: 'instruction:issue', withdrawn: 'instruction:issue' },
    withdrawn: {},
  },
};
