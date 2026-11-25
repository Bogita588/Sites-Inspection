// PROVISIONAL. Not approved PLENG policy. Edit this file to change the inspection workflow.
// Each entry: from-status -> to-status: permission needed.
//
// Inspections are not requested or approved: this site does not handle visit logistics. Anyone but the client opens a page,
// and the project manager closes it once everyone has written on it, recording who was present.
import type { PermissionKey } from '../../database/seeds/config/permissions.catalog.js';
import type { SiteVisitStatus } from '../../shared/constants/database.js';
import type { WorkflowConfig } from '../../shared/workflow/state-machine.js';

export const SITE_VISIT_WORKFLOW: WorkflowConfig<SiteVisitStatus, PermissionKey> = {
  initial: 'open',
  transitions: {
    // A planned inspection is started on site by anyone who may open one, or cancelled if it will not happen. An open one is closed.
    scheduled: { open: 'sim_page:open', cancelled: 'sim_page:open' },
    open: { closed: 'sim_page:close' },
  },
};
