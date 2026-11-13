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

export const RECORD_TYPES = ['site_visit', 'instruction', 'defect', 'observation', 'document', 'meeting', 'progress_report', 'extension_request'] as const;

/** Human-readable reference prefixes (Engineering Rule 10), e.g. SV-0012. */
export const RECORD_TYPE_PREFIXES = {
  site_visit: 'SV',
  instruction: 'INS',
  defect: 'DEF',
  observation: 'OBS',
  document: 'DOC',
  meeting: 'MTG',
  progress_report: 'PRG',
  extension_request: 'EOT',
} as const satisfies Record<(typeof RECORD_TYPES)[number], string>;

// ---- Stage 3: site operations -------------------------------------------

/** Who may see a record. Checked against the viewer's organisation role on the project. */
// An AUDIENCE, not a level. internal = PLENG only; contractor = PLENG and the contractor; client = PLENG and the client;
// all_parties = PLENG, the contractor and the client (the default for entries on a SIM page).
export const VISIBILITIES = ['internal', 'contractor', 'client', 'all_parties'] as const;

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

// An inspection's SIM page is OPEN (anyone but the client may write on it) or CLOSED (locked). The older request-and-approval
// statuses are kept only so that rows written before this change stay valid; the seed converts them to open or closed.
export const SITE_VISIT_STATUSES = ['open', 'closed', 'requested', 'approved', 'rejected', 'completed', 'cancelled'] as const;
export const LEGACY_OPEN_VISIT_STATUSES = ['requested', 'approved'] as const;
export const LEGACY_CLOSED_VISIT_STATUSES = ['completed', 'rejected', 'cancelled'] as const;

/** The kinds of inspection a person may choose now. Older kinds stay valid in the database but are not offered. */
export const OFFERED_SITE_VISIT_TYPES = ['routine', 'random', 'stage_inspection', 'emergency', 'follow_up', 'final_inspection'] as const;

/** Roles that exist in old rows but may no longer be given to anyone. */
export const RETIRED_PROJECT_ROLE_KEYS = ['main_consultant_engineer'] as const;

export const ATTENDANCE_STATUSES = ['invited', 'attended', 'absent'] as const;

export const INSTRUCTION_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;

// An instruction is written, issued, acknowledged and worked on by the contractor, who then submits it. The clerk of works verifies it
// on site with evidence (site_verified), and the project manager closes it (completed). With no clerk of works, the PM verifies
// directly. 'paused' means the instruction itself is paused; it is not the same thing as the TYPE "Suspension / Hold Work". The old
// name 'on_hold' stays valid only so that old rows keep working until the seed converts them.
export const INSTRUCTION_STATUSES = [
  'draft',
  'issued',
  'acknowledged',
  'in_progress',
  'submitted_for_verification',
  'site_verified',
  'completed',
  'paused',
  'withdrawn',
  'reopened',
  'on_hold',
] as const;

/** What an instruction is for. One must be chosen when it is written, and it is fixed once issued (an amendment, with a reason, can change it). */
export const INSTRUCTION_TYPES = [
  'defect_rectification',
  'design_clarification',
  'design_change',
  'hse_compliance',
  'quality_testing',
  'work_sequence',
  'suspension_hold',
  'site_logistics',
  'statutory_compliance',
] as const;

/** A suggestion that the type pre-fills; the author can change both. A design change almost always affects the BOQ. */
export const INSTRUCTION_TYPE_DEFAULTS: Record<(typeof INSTRUCTION_TYPES)[number], { priority: (typeof INSTRUCTION_PRIORITIES)[number]; affectsBoq: boolean }> = {
  defect_rectification: { priority: 'medium', affectsBoq: false },
  design_clarification: { priority: 'medium', affectsBoq: false },
  design_change: { priority: 'medium', affectsBoq: true },
  hse_compliance: { priority: 'high', affectsBoq: false },
  quality_testing: { priority: 'medium', affectsBoq: false },
  work_sequence: { priority: 'medium', affectsBoq: false },
  suspension_hold: { priority: 'high', affectsBoq: false },
  site_logistics: { priority: 'low', affectsBoq: false },
  statutory_compliance: { priority: 'high', affectsBoq: false },
};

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
export const ATTACHMENT_ENTITY_TYPES = ['observation', 'instruction', 'defect', 'document_revision', 'site_visit', 'progress_report', 'extension_request'] as const;

export const ATTACHMENT_STATUSES = ['pending', 'uploaded', 'rejected'] as const;
// 'sim_page' is a photo of a page of the physical Site Instruction Manual, attached to a record.
export const ATTACHMENT_KINDS = ['evidence', 'sim_page'] as const;

// What a site record is about. Health and safety records default to high priority (Business rule, G9).
export const RECORD_CATEGORIES = ['general', 'quality', 'health_safety', 'design', 'progress', 'other'] as const;

// ---- Stage 4 and 5B: documents, meetings, responses, user tokens -------------

export const DOCUMENT_CATEGORIES = [
  'architectural_drawing',
  'structural_drawing',
  'services_drawing',
  'specification',
  'boq',
  'contract',
  'tender_document',
  'test_certificate',
  'laboratory_report',
  'contractor_submission',
  'cow_report',
  'meeting_minutes',
  'variation_document',
  'valuation_document',
  'completion_document',
  'other',
] as const;

export const REVISION_STATUSES = ['for_review', 'approved', 'superseded', 'rejected'] as const;

export const MEETING_TYPES = [
  'site',
  'progress',
  'technical_coordination',
  'client',
  'contractor',
  'design_review',
  'handover',
] as const;

export const MEETING_STATUSES = ['scheduled', 'held', 'minutes_issued', 'cancelled'] as const;
export const MEETING_ITEM_KINDS = ['decision', 'action'] as const;
export const MEETING_ITEM_STATUSES = ['recorded', 'open', 'done', 'cancelled'] as const;

export const RESPONSE_KINDS = ['response', 'clarification_request', 'clarification_reply'] as const;

export const USER_TOKEN_PURPOSES = ['invite', 'password_reset'] as const;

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
export type InstructionType = (typeof INSTRUCTION_TYPES)[number];
export type DefectSeverity = (typeof DEFECT_SEVERITIES)[number];
export type DefectStatus = (typeof DEFECT_STATUSES)[number];
export type AttachmentEntityType = (typeof ATTACHMENT_ENTITY_TYPES)[number];
export type AttachmentStatus = (typeof ATTACHMENT_STATUSES)[number];
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];
export type RecordCategory = (typeof RECORD_CATEGORIES)[number];
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];
export type RevisionStatus = (typeof REVISION_STATUSES)[number];
export type MeetingType = (typeof MEETING_TYPES)[number];
export type MeetingStatus = (typeof MEETING_STATUSES)[number];
export type MeetingItemKind = (typeof MEETING_ITEM_KINDS)[number];
export type MeetingItemStatus = (typeof MEETING_ITEM_STATUSES)[number];
export type ResponseKind = (typeof RESPONSE_KINDS)[number];
export type UserTokenPurpose = (typeof USER_TOKEN_PURPOSES)[number];

// ---- Wave 3: field reports, progress and extensions of time ----------------
// PROVISIONAL workflow. A report is written (draft), sent (submitted), then the project manager signs it off or returns it.
// Consultants recommend; they never decide. A signed-off report is locked: corrections go in a new report.
export const PROGRESS_REPORT_STATUSES = ['draft', 'submitted', 'returned', 'signed_off'] as const;
export type ProgressReportStatus = (typeof PROGRESS_REPORT_STATUSES)[number];

export const RECOMMENDATION_STANCES = ['agree', 'query'] as const;
export type RecommendationStance = (typeof RECOMMENDATION_STANCES)[number];

export const EXTENSION_STATUSES = ['requested', 'granted', 'declined', 'withdrawn'] as const;
export type ExtensionStatus = (typeof EXTENSION_STATUSES)[number];
