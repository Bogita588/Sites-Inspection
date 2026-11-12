// PROVISIONAL. Not approved PLENG policy. Edit this file to change the field report workflow.
// Each entry: from-status -> to-status: permission needed.
//
// A report is written (draft), sent (submitted), then the project manager decides: sign it off, or return it with a reason.
// A returned report goes back to its author, who corrects it and sends it again. A signed-off report is final: corrections go
// in a new report. Consultants recommend on a submitted report, but that is advice, not a status: it moves nothing.
import type { PermissionKey } from '../../database/seeds/config/permissions.catalog.js';
import type { ProgressReportStatus } from '../../shared/constants/database.js';
import type { WorkflowConfig } from '../../shared/workflow/state-machine.js';

export const PROGRESS_WORKFLOW: WorkflowConfig<ProgressReportStatus, PermissionKey> = {
  initial: 'draft',
  transitions: {
    draft: { submitted: 'progress:submit' },
    returned: { submitted: 'progress:submit' },
    submitted: { signed_off: 'progress:verify', returned: 'progress:verify' },
    signed_off: {},
  },
};

/** The statuses in which the author may still change the report and its files. */
export const EDITABLE_STATUSES: readonly ProgressReportStatus[] = ['draft', 'returned'];
