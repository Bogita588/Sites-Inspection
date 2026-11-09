export const ORGANISATION_TYPES = ['pleng', 'client', 'contractor', 'other'] as const;

export const USER_STATUSES = ['invited', 'active', 'disabled'] as const;

export const ROLE_SCOPES = ['system', 'project'] as const;

export const PROJECT_LIFECYCLE_PHASES = [
  'scoping',
  'design',
  'tendering',
  'implementation',
  'completion',
] as const;

export const PROJECT_STATUSES = ['active', 'on_hold', 'completed', 'archived'] as const;

export const PROJECT_ORGANISATION_ROLES = ['client', 'contractor', 'consultant'] as const;

export const PROJECT_MEMBER_STATUSES = ['active', 'ended'] as const;

export const RECORD_TYPES = ['site_visit', 'instruction', 'defect', 'observation'] as const;

/** Human-readable reference prefixes (Engineering Rule 10), e.g. SV-0012. */
export const RECORD_TYPE_PREFIXES = {
  site_visit: 'SV',
  instruction: 'INS',
  defect: 'DEF',
  observation: 'OBS',
} as const satisfies Record<(typeof RECORD_TYPES)[number], string>;

export type OrganisationType = (typeof ORGANISATION_TYPES)[number];
export type UserStatus = (typeof USER_STATUSES)[number];
export type RoleScope = (typeof ROLE_SCOPES)[number];
export type ProjectLifecyclePhase = (typeof PROJECT_LIFECYCLE_PHASES)[number];
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type ProjectOrganisationRole = (typeof PROJECT_ORGANISATION_ROLES)[number];
export type ProjectMemberStatus = (typeof PROJECT_MEMBER_STATUSES)[number];
export type RecordType = (typeof RECORD_TYPES)[number];
