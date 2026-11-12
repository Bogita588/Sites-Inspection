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
  { key: 'main_consultant', name: 'Main Consultant', description: 'Sees every project. May approve and close, but not issue or verify technical work.', scope: 'system' },
  { key: 'project_manager', name: 'Project Manager', description: 'Project coordination and client communication.', scope: 'project' },
  { key: 'consultant', name: 'Consultant', description: 'Architect, engineer, services engineer or quantity surveyor.', scope: 'project' },
  { key: 'main_consultant_engineer', name: 'Main Consultant Engineer', description: 'Cross-disciplinary technical oversight.', scope: 'project' },
  { key: 'clerk_of_works', name: 'Clerk of Works', description: 'Client-side site monitor and primary follow-up person.', scope: 'project' },
  { key: 'contractor_representative', name: 'Contractor Representative', description: 'Contractor team member acting on assigned items.', scope: 'project' },
  { key: 'client_representative', name: 'Client Representative', description: 'Client-side viewer of shared information.', scope: 'project' },
] as const satisfies readonly RoleSeed[];

export type RoleKey = (typeof ROLE_DEFINITIONS)[number]['key'];

const consultant: readonly PermissionKey[] = [
  'project:view',
  'site_visit:request', 'site_visit:view', 'site_visit:record',
  'sim_page:upload', 'sim_page:view',
  'instruction:view', 'instruction:create', 'instruction:issue', 'instruction:verify',
  // A consultant may start a project. They are placed on it as its project manager (see createProject).
  'project:create',
  'defect:view', 'defect:create', 'defect:assign', 'defect:verify', 'defect:edit',
  'observation:edit',
  'instruction:amend',
  'site_visit:request_emergency',
  'progress:view', 'progress:review', 'extension:view',
  'document:view', 'document:upload', 'document:manage',
  'meeting:view', 'meeting:create', 'meeting:record',
];

export const ROLE_PERMISSIONS: Record<RoleKey, readonly PermissionKey[]> = {
  // Administrative only: creates projects and assigns people. Never technical authority.
  ict_admin: ['user:view', 'user:manage', 'audit:view', 'project:view', 'project:create', 'project:edit', 'project:manage_members', 'organisation:create', 'settings:view', 'settings:manage'],
  // System-wide: every project, every record (visibility does not limit a system permission). Deliberately no issue/verify.
  main_consultant: [
    'project:view', 'project:close',
    'site_visit:view', 'site_visit:approve', 'site_visit:approve_emergency',
    'sim_page:view', 'instruction:view', 'defect:view', 'progress:view', 'extension:view',
    'document:view', 'document:manage', 'meeting:view', 'audit:view',
  ],
  project_manager: [
    // Creates project workspaces, adds pre-registered people, files site instructions (with a discipline label),
    // and is the final authority on submissions.
    'project:view', 'project:create', 'project:edit', 'project:manage_members', 'project:close', 'organisation:create',
    // The PM opens (approves) every visit, ordinary or emergency, and may write on any open SIM page.
    'site_visit:request', 'site_visit:request_emergency', 'site_visit:approve', 'site_visit:approve_emergency', 'site_visit:view', 'site_visit:record',
    'sim_page:upload', 'sim_page:view', 'sim_page:manage',
    'instruction:view', 'instruction:create', 'instruction:issue', 'instruction:amend',
    'defect:view', 'defect:create', 'defect:edit', 'defect:assign',
    'observation:edit',
    'progress:view', 'progress:review', 'progress:verify', 'extension:view', 'extension:decide',
    'document:view', 'document:upload', 'document:manage',
    'meeting:view', 'meeting:create', 'meeting:record',
    'user:view', 'audit:view',
  ],
  consultant,
  // Per-project form of the main consultant (kept so existing projects and demo data still work). The system role above is the
  // intended form: it sees and approves on every project.
  main_consultant_engineer: [...consultant, 'site_visit:approve', 'site_visit:approve_emergency', 'audit:view'],
  clerk_of_works: [
    'project:view',
    'site_visit:request', 'site_visit:request_emergency', 'site_visit:view', 'site_visit:record',
    'observation:edit', 'defect:edit',
    'sim_page:upload', 'sim_page:view',
    // Routine corrective work only; the real limit is a pending PLENG decision.
    'instruction:view', 'instruction:verify',
    'defect:view', 'defect:create', 'defect:verify',
    'progress:view', 'progress:submit', 'progress:review', 'extension:view',
    'document:view', 'document:upload',
    'meeting:view', 'meeting:create', 'meeting:record',
  ],
  contractor_representative: [
    'project:view',
    'site_visit:request', 'site_visit:request_emergency', 'site_visit:view',
    'sim_page:view',
    'instruction:view', 'instruction:acknowledge', 'instruction:respond',
    'defect:view', 'defect:create', 'defect:respond',
    'progress:view', 'progress:submit', 'extension:view', 'extension:request',
    'document:view', 'document:upload',
    'meeting:view',
  ],
  // Views what is shared with the client, may receive notifications and may request a visit.
  client_representative: [
    'project:view', 'site_visit:request', 'site_visit:request_emergency', 'site_visit:view', 'sim_page:view', 'instruction:view', 'defect:view', 'progress:view', 'document:view', 'meeting:view',
  ],
};
