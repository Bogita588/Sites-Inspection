// PROVISIONAL. Not approved PLENG policy. Edit this file to change who may approve a revision.
// A revision starts as for_review. Approving it makes it the current revision and moves the
// previous current one to superseded (done by the service, never by hand).
import type { PermissionKey } from '../../database/seeds/config/permissions.catalog.js';
import type { RevisionStatus } from '../../shared/constants/database.js';
import type { WorkflowConfig } from '../../shared/workflow/state-machine.js';

export const REVISION_WORKFLOW: WorkflowConfig<RevisionStatus, PermissionKey> = {
  initial: 'for_review',
  transitions: {
    for_review: { approved: 'document:manage', rejected: 'document:manage' },
  },
};
