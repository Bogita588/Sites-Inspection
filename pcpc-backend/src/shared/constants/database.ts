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

// ---- Stage 3: site operations -------------------------------------------

/** Who may see a record. Checked against the viewer's organisation role on the project. */
export const VISIBILITIES = ['internal', 'contractor', 'client'] as const;

export const SITE_VISIT_TYPES = [
  'scheduled',
  'routine',
  'random',
  'emergency',
  'contractor_requested',
  'cow_requested',
  'stage_inspection',
  'follow_up',
  'final_inspection',
] as const;

export const SITE_VISIT_STATUSES = ['requested', 'approved', 'rejected', 'completed', 'cancelled'] as const;

export const ATTENDANCE_STATUSES = ['invited', 'attended', 'absent'] as const;

export const INSTRUCTION_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;

export const INSTRUCTION_STATUSES = [
  'draft',
  'issued',
  'acknowledged',
  'in_progress',
  'submitted_for_verification',
  'completed',
  'on_hold',
  'withdrawn',
  'reopened',
] as const;

// ---- Stage 4: defects and evidence ----------------------------------------

export const DEFECT_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;

export const DEFECT_STATUSES = [
  'open',
  'assigned',
  'in_progress',
  'submitted_for_verification',
  'closed',
  'reopened',
] as const;

/** Records that evidence (photos, documents) can be attached to. */
export const ATTACHMENT_ENTITY_TYPES = ['observation', 'instruction', 'defect'] as const;

export const ATTACHMENT_STATUSES = ['pending', 'uploaded', 'rejected'] as const;

export type OrganisationType = (typeof ORGANISATION_TYPES)[number];
export type UserStatus = (typeof USER_STATUSES)[number];
export type RoleScope = (typeof ROLE_SCOPES)[number];
export type ProjectLifecyclePhase = (typeof PROJECT_LIFECYCLE_PHASES)[number];
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type ProjectOrganisationRole = (typeof PROJECT_ORGANISATION_ROLES)[number];
export type ProjectMemberStatus = (typeof PROJECT_MEMBER_STATUSES)[number];
export type RecordType = (typeof RECORD_TYPES)[number];
export type Visibility = (typeof VISIBILITIES)[number];
export type SiteVisitType = (typeof SITE_VISIT_TYPES)[number];
export type SiteVisitStatus = (typeof SITE_VISIT_STATUSES)[number];
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
export type InstructionPriority = (typeof INSTRUCTION_PRIORITIES)[number];
export type InstructionStatus = (typeof INSTRUCTION_STATUSES)[number];
export type DefectSeverity = (typeof DEFECT_SEVERITIES)[number];
export type DefectStatus = (typeof DEFECT_STATUSES)[number];
export type AttachmentEntityType = (typeof ATTACHMENT_ENTITY_TYPES)[number];
export type AttachmentStatus = (typeof ATTACHMENT_STATUSES)[number];
