// PROVISIONAL. Not approved PLENG policy. Edit this file to change the meeting workflow.
// Once minutes are issued they are locked. Action items can still be completed afterwards.
import type { PermissionKey } from '../../database/seeds/config/permissions.catalog.js';
import type { MeetingStatus } from '../../shared/constants/database.js';
import type { WorkflowConfig } from '../../shared/workflow/state-machine.js';

export const MEETING_WORKFLOW: WorkflowConfig<MeetingStatus, PermissionKey> = {
  initial: 'scheduled',
  transitions: {
    scheduled: { held: 'meeting:record', cancelled: 'meeting:create' },
    held: { minutes_issued: 'meeting:record' },
  },
};
