// PROVISIONAL. Not approved PLENG policy. Edit this file to change the visit workflow.
// Each entry: from-status -> to-status: permission needed.
import type { PermissionKey } from '../../database/seeds/config/permissions.catalog.js';
import type { SiteVisitStatus } from '../../shared/constants/database.js';
import type { WorkflowConfig } from '../../shared/workflow/state-machine.js';

export const SITE_VISIT_WORKFLOW: WorkflowConfig<SiteVisitStatus, PermissionKey> = {
  initial: 'requested',
  transitions: {
    requested: {
      approved: 'site_visit:approve',
      rejected: 'site_visit:approve',
      cancelled: 'site_visit:request',
    },
    approved: {
      completed: 'site_visit:record',
      cancelled: 'site_visit:approve',
    },
  },
};
