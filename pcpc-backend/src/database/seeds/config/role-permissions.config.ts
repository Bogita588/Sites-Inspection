// PROVISIONAL. Not approved PLENG policy. Edit config and re-run `pnpm db:seed` to change.
// Based on the recommended matrix in Business Requirements section 18.7.
// ICT admin is a system role and must never hold engineering authority
// (no instruction:issue, instruction:verify, defect:verify, approvals).

import type { RoleScope } from '../../../shared/constants/database.js';
import type { PermissionKey } from './permissions.catalog.js';

export interface RoleSeed {
  key: string;
  name: string;
  description: string;
  scope: RoleScope;
}

export const ROLE_DEFINITIONS = [
  { key: 'ict_admin', name: 'ICT Administrator', description: 'Platform administration and user support. No engineering authority.', scope: 'system' },
  { key: 'main_consultant', name: 'Main Consultant', description: 'Sees every project and closes projects. Views the Site Instruction Book; does not write in it, issue or verify.', scope: 'system' },
  { key: 'project_manager', name: 'Project Manager', description: 'Project coordination and client communication.', scope: 'project' },
  { key: 'consultant', name: 'Consultant', description: 'Architect, engineer, services engineer or quantity surveyor. Writes observations and instructions in the Site Instruction Book.', scope: 'project' },
  { key: 'clerk_of_works', name: 'Clerk of Works', description: "On site for the client. Writes observations and instructions in the Site Instruction Book with the consultants, and verifies finished work.", scope: 'project' },
  { key: 'contractor_representative', name: 'Contractor Representative', description: 'Contractor team member acting on assigned items.', scope: 'project' },
  { key: 'client_representative', name: 'Client Representative', description: 'Client-side viewer of shared information.', scope: 'project' },
] as const satisfies readonly RoleSeed[];

export type RoleKey = (typeof ROLE_DEFINITIONS)[number]['key'];

const consultant: readonly PermissionKey[] = [
  'project:view',
  'site_visit:view', 'sim_page:open', 'sim_page:upload', 'sim_page:view',
  'observation:create',
  'instruction:view', 'instruction:create', 'instruction:issue',
  // A consultant may start a project. They are placed on it as its project manager (see createProject).
  'project:create',
  'defect:view', 'defect:create', 'defect:assign', 'defect:verify', 'defect:edit',
  'observation:edit',
  'instruction:amend',
  'progress:view', 'progress:review', 'extension:view',
  'document:view', 'document:upload', 'document:manage',
  'meeting:view', 'meeting:create', 'meeting:record',
];

export const ROLE_PERMISSIONS: Record<RoleKey, readonly PermissionKey[]> = {
  // Administrative only: creates projects and assigns people. Never technical authority.
  ict_admin: ['user:view', 'user:manage', 'audit:view', 'project:view', 'project:create', 'project:edit', 'project:manage_members', 'project:change_manager', 'organisation:create', 'settings:view', 'settings:manage'],
  // System-wide: every project, every record (visibility does not limit a system permission). Deliberately no issue/verify.
  main_consultant: [
    'project:view', 'project:close',
    'site_visit:view', 'sim_page:open', 'sim_page:view',
    'instruction:view', 'defect:view', 'progress:view', 'extension:view',
    'document:view', 'document:manage', 'meeting:view', 'audit:view',
  ],
  project_manager: [
    // Creates project workspaces and adds pre-registered people. Reads the Site Instruction Book and verifies and closes the work
    // instructed in it; the consultants and the clerk of works are the ones who write in it. The final authority on submissions.
    'project:view', 'project:create', 'project:edit', 'project:manage_members', 'project:close', 'organisation:create',
    // The PM opens inspections like anyone else, and is the one who closes them (recording who was present).
    'site_visit:view', 'sim_page:open', 'sim_page:close', 'sim_page:upload', 'sim_page:view',
    'instruction:view', 'instruction:verify',
    'defect:view', 'defect:create', 'defect:edit', 'defect:assign',
    'progress:view', 'progress:review', 'progress:verify', 'extension:view', 'extension:decide',
    'document:view', 'document:upload', 'document:manage',
    'meeting:view', 'meeting:create', 'meeting:record',
    'user:view', 'audit:view',
  ],
  consultant,
  clerk_of_works: [
    'project:view',
    'site_visit:view', 'sim_page:open', 'observation:create', 'observation:edit', 'defect:edit',
    'sim_page:upload', 'sim_page:view',
    // Writes instructions with the consultants, and verifies finished work on site.
    'instruction:view', 'instruction:create', 'instruction:issue', 'instruction:amend', 'instruction:verify_site',
    'defect:view', 'defect:create', 'defect:verify',
    'progress:view', 'progress:submit', 'progress:review', 'extension:view',
    'document:view', 'document:upload',
    'meeting:view', 'meeting:create', 'meeting:record',
  ],
  contractor_representative: [
    'project:view',
    'site_visit:view', 'sim_page:open', 'sim_page:view',
    'instruction:view', 'instruction:acknowledge', 'instruction:respond',
    'defect:view', 'defect:create', 'defect:respond',
    'progress:view', 'progress:submit', 'extension:view', 'extension:request',
    'document:view', 'document:upload',
    'meeting:view',
  ],
  // Views what is shared with the client and may receive notifications. Cannot write.
  client_representative: [
    // The client may open an inspection and read what is shared with them. They write nothing in the book.
    'project:view', 'site_visit:view', 'sim_page:open', 'sim_page:view', 'instruction:view', 'defect:view', 'progress:view', 'document:view', 'meeting:view',
  ],
};
