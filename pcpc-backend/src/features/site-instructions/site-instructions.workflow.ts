// PROVISIONAL. Not approved PLENG policy. Edit this file to change the instruction workflow.
// Each entry: from-status -> to-status: permission needed.
// Overdue is NOT a status. It is computed from the due date.
//
// Verification has two steps. The CLERK OF WORKS verifies the work on site, with evidence
// (site_verified). The PROJECT MANAGER then verifies and closes it (completed). With no clerk of works on the project, the project
// manager verifies directly. Either of them can send the work back to the contractor, with a reason. Nobody else verifies.
import type { PermissionKey } from '../../database/seeds/config/permissions.catalog.js';
import type { InstructionStatus } from '../../shared/constants/database.js';
import type { WorkflowConfig } from '../../shared/workflow/state-machine.js';

export const INSTRUCTION_WORKFLOW: WorkflowConfig<InstructionStatus, PermissionKey> = {
  initial: 'draft',
  transitions: {
    draft: { issued: 'instruction:issue', withdrawn: 'instruction:create' },
    // An instruction is in force the moment it is issued: there is no acknowledgement step, so everything that followed one follows the
    // issue. `acknowledged` stays only as an old state (and an old API move) so that earlier instructions and their links keep working.
    // "Work complete": the contractor (or PLENG on their behalf) reports the work done, from any point where the work is theirs to report.
    issued: { in_progress: 'instruction:respond', submitted_for_verification: 'instruction:respond', site_verified: 'instruction:verify_site', completed: 'instruction:verify', paused: 'instruction:issue', withdrawn: 'instruction:issue', acknowledged: 'instruction:acknowledge' },
    // The contractor acknowledges the whole set from an inspection at once and then works; there is no "start work" or "submit" step.
    // The clerk of works checks the work on site at the next visit (the follow-up form), and the project manager closes it.
    acknowledged: { in_progress: 'instruction:respond', submitted_for_verification: 'instruction:respond', site_verified: 'instruction:verify_site', completed: 'instruction:verify', paused: 'instruction:issue', withdrawn: 'instruction:issue' },
    // LEGACY: the old contractor steps (acknowledged -> in_progress -> submitted). Nothing in the app offers them any more; the API still
    // accepts them so that old rows and old links can still be finished. They are removed in a later clean-up.
    in_progress: { submitted_for_verification: 'instruction:respond', site_verified: 'instruction:verify_site', completed: 'instruction:verify', paused: 'instruction:issue', withdrawn: 'instruction:issue' },
    // Evidence is not verification: only a verifier can move it on, or send it back. The service adds the finer rules.
    submitted_for_verification: { site_verified: 'instruction:verify_site', completed: 'instruction:verify', issued: 'instruction:verify_site', acknowledged: 'instruction:verify_site', in_progress: 'instruction:verify_site', withdrawn: 'instruction:withdraw' },
    site_verified: { completed: 'instruction:verify', issued: 'instruction:verify', acknowledged: 'instruction:verify', in_progress: 'instruction:verify', withdrawn: 'instruction:withdraw' },
    // Reopening keeps the earlier completion in the audit history.
    completed: { reopened: 'instruction:verify' },
    reopened: { submitted_for_verification: 'instruction:respond', site_verified: 'instruction:verify_site', completed: 'instruction:verify', in_progress: 'instruction:respond', withdrawn: 'instruction:issue' },
    paused: { issued: 'instruction:issue', acknowledged: 'instruction:issue', in_progress: 'instruction:issue', withdrawn: 'instruction:issue' },
    // Old rows only: the seed converts 'on_hold' to 'paused'.
    on_hold: { paused: 'instruction:issue', acknowledged: 'instruction:issue', in_progress: 'instruction:issue', withdrawn: 'instruction:issue' },
    withdrawn: {},
  },
};
