// PROVISIONAL. Not approved PLENG policy. Edit this file to change the defect workflow.
// Each entry: from-status -> to-status: permission needed.
// Overdue is NOT a status. It is computed from the due date.
import type { PermissionKey } from '../../database/seeds/config/permissions.catalog.js';
import type { DefectStatus } from '../../shared/constants/database.js';
import type { WorkflowConfig } from '../../shared/workflow/state-machine.js';

export const DEFECT_WORKFLOW: WorkflowConfig<DefectStatus, PermissionKey> = {
  initial: 'open',
  transitions: {
    open: { assigned: 'defect:assign' },
    // Assigned to itself means re-assigning to another team or person.
    assigned: { in_progress: 'defect:respond', assigned: 'defect:assign' },
    in_progress: { submitted_for_verification: 'defect:respond' },
    // Evidence is not verification: only a verifier can close, or send it back.
    submitted_for_verification: { closed: 'defect:verify', in_progress: 'defect:verify' },
    // Reopening keeps the earlier closure in the audit history.
    closed: { reopened: 'defect:verify' },
    reopened: { in_progress: 'defect:respond', assigned: 'defect:assign' },
  },
};
