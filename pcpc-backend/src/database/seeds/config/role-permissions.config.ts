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
  { key: 'main_consultant', name: 'Project Lead', description: 'Sees every project, creates projects and edits their details, and closes projects. Views the Site Instruction Book; does not write in it, issue or verify (unless also added to a project as a consultant).', scope: 'system' },
  { key: 'project_manager', name: 'Project Manager', description: 'Project coordination and client communication. A consultant too: writes observations and instructions in the Site Instruction Book, and verifies and closes the work.', scope: 'project' },
  { key: 'consultant', name: 'Consultant', description: 'Architect, engineer, services engineer or quantity surveyor. Writes observations and instructions in the Site Instruction Book.', scope: 'project' },
  { key: 'clerk_of_works', name: 'Clerk of Works', description: "On site for the client. Writes observations and instructions in the Site Instruction Book with the consultants, and verifies finished work.", scope: 'project' },
  { key: 'contractor_representative', name: 'Contractor Representative', description: 'Contractor team member acting on assigned items.', scope: 'project' },
  { key: 'client_representative', name: 'Client Representative', description: 'Client-side viewer of shared information.', scope: 'project' },
  { key: 'beneficiary_representative', name: 'Beneficiary Representative', description: 'Represents the beneficiary (the school or hospital the project is for), apart from the client. Reads what is shared with the client side and writes suggestions.', scope: 'project' },
] as const satisfies readonly RoleSeed[];

export type RoleKey = (typeof ROLE_DEFINITIONS)[number]['key'];

const consultant: readonly PermissionKey[] = [
  'project:view',
  // Consultants close an inspection on site, as the project manager does. The clerk of works does not.
  'site_visit:view', 'sim_page:open', 'sim_page:close', 'sim_page:upload', 'sim_page:view',
  'observation:create',
  'instruction:view', 'instruction:create', 'instruction:issue',
  // A consultant verifies and closes the instructions they wrote themselves (the project manager closes any).
  'instruction:close_own',
  'observation:edit',
  'suggestion:view', 'suggestion:create',
  'instruction:amend',
  'progress:view', 'progress:review', 'extension:view',
  'document:view', 'document:upload', 'document:manage',
];

// What the client's side may do: read what is shared with them, open an inspection, and write suggestions. The beneficiary representative
// holds exactly the same rights, apart from the client (a project's beneficiary is not the client).
const clientSide: readonly PermissionKey[] = [
  // The client may open an inspection and read what is shared with them. They write nothing in the book.
  'project:view', 'site_visit:view', 'sim_page:open', 'sim_page:view', 'instruction:view', 'progress:view', 'document:view',
  // Their own voice: writes suggestions and reads every one.
  'suggestion:view', 'suggestion:create',
];

export const ROLE_PERMISSIONS: Record<RoleKey, readonly PermissionKey[]> = {
  // Administrative only: creates projects and assigns people. Never technical authority.
  ict_admin: ['user:view', 'user:manage', 'audit:view', 'project:view', 'project:create', 'project:edit', 'project:manage_members', 'project:change_manager', 'project:update_phase', 'organisation:create', 'organisation:edit', 'settings:view', 'settings:manage'],
  // System-wide: every project, every record (visibility does not limit a system permission). Deliberately no issue/verify.
  // The Project Lead (one of several) creates projects from the company's project list and edits their details. Choosing the project manager
  // needs a look-up of people (user:view), and a new client may need adding (organisation:create). The project manager, or the Project Lead acting for them, then builds the team.
  main_consultant: [
    'project:view', 'project:close', 'project:create', 'project:edit', 'project:update_phase', 'project:manage_members', 'project:add_site_person', 'organisation:create', 'organisation:edit', 'user:view',
    // Withdraws an issued instruction, with a reason. It is never deleted, and the contractor still sees it.
    'instruction:withdraw',
    // Writes in the Site Instruction Book of EVERY project, without being added to each one (a platform role applies everywhere): the same
    // as a consultant, plus closing an inspection on site. Verifying finished work, deciding suggestions and the progress figures stay with
    // the project's own people. Every write carries the Project Lead's own name.
    'site_visit:view', 'sim_page:open', 'sim_page:close', 'sim_page:upload', 'sim_page:view',
    'observation:create', 'observation:edit', 'suggestion:create',
    'instruction:view', 'instruction:create', 'instruction:issue', 'instruction:amend',
    'progress:view', 'extension:view', 'suggestion:view',
    'document:view', 'document:manage', 'audit:view', 'oversight:view',
  ],
  project_manager: [
    // Builds the team of a project the Project Lead created for them, adds pre-registered people, and edits that project's details (all of
    // them, the budget included). project:edit is held on the project only: it does not let them create projects, and a closed project stays
    // read-only for them (only a platform-wide project:edit reopens it). A project manager is a consultant (architect, engineer, QS...), so they write in the Site Instruction Book like the other
    // consultants, and also verify and close the work instructed in it. The final authority on submissions.
    'project:view', 'project:edit', 'project:manage_members', 'project:add_site_person', 'project:close', 'project:update_phase', 'organisation:create',
    // The PM opens inspections like anyone else, and is the one who closes them (recording who was present).
    'site_visit:view', 'sim_page:open', 'sim_page:close', 'sim_page:upload', 'sim_page:view',
    'observation:create', 'observation:edit', 'suggestion:view', 'suggestion:create', 'suggestion:decide',
    'instruction:view', 'instruction:create', 'instruction:issue', 'instruction:amend', 'instruction:withdraw', 'instruction:verify',
    'progress:view', 'progress:review', 'progress:verify', 'progress:request', 'extension:view', 'extension:decide',
    'document:view', 'document:upload', 'document:manage',
    'user:view', 'audit:view', 'oversight:view',
  ],
  consultant,
  clerk_of_works: [
    // Registers a contractor's representative on site (the service allows them nothing else).
    'project:view', 'project:add_site_person',
    'site_visit:view', 'sim_page:open', 'observation:create', 'observation:edit', 'suggestion:view', 'suggestion:create',
    'sim_page:upload', 'sim_page:view',
    // Writes instructions with the consultants, and verifies finished work on site.
    'instruction:view', 'instruction:create', 'instruction:issue', 'instruction:amend', 'instruction:verify_site',
    'progress:view', 'progress:submit', 'progress:review', 'extension:view',
    'document:view', 'document:upload',
  ],
  contractor_representative: [
    'project:view',
    'site_visit:view', 'sim_page:open', 'sim_page:view',
    'instruction:view', 'instruction:acknowledge', 'instruction:respond', 'suggestion:view',
    'progress:view', 'progress:submit', 'extension:view', 'extension:request',
    'document:view', 'document:upload',
  ],
  // Views what is shared with the client and may receive notifications. Cannot write.
  client_representative: clientSide,
  beneficiary_representative: clientSide,
};
