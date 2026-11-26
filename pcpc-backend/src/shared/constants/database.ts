export const ORGANISATION_TYPES = ['pleng', 'client', 'contractor', 'other'] as const;

export const USER_STATUSES = ['invited', 'active', 'disabled'] as const;

export const ROLE_SCOPES = ['system', 'project'] as const;

/** Where a project stands. Not a sequence: some projects skip stages, and any stage can be set at any time. A project can be Completed without being Closed. */
export const PROJECT_LIFECYCLE_PHASES = [
  'design_stage',
  'dr_submitted',
  'tendering',
  'pending_ter',
  're_tendering',
  'pending_ter_approval',
  'in_progress',
  'completed',
  'closed',
  'on_hold',
] as const;

/** The 47 counties of Kenya, as written on the project form. */
export const KENYA_COUNTIES = [
  'Baringo', 'Bomet', 'Bungoma', 'Busia', 'Elgeyo-Marakwet', 'Embu', 'Garissa', 'Homa Bay', 'Isiolo', 'Kajiado', 'Kakamega', 'Kericho',
  'Kiambu', 'Kilifi', 'Kirinyaga', 'Kisii', 'Kisumu', 'Kitui', 'Kwale', 'Laikipia', 'Lamu', 'Machakos', 'Makueni', 'Mandera', 'Marsabit',
  'Meru', 'Migori', 'Mombasa', "Murang'a", 'Nairobi', 'Nakuru', 'Nandi', 'Narok', 'Nyamira', 'Nyandarua', 'Nyeri', 'Samburu', 'Siaya',
  'Taita-Taveta', 'Tana River', 'Tharaka-Nithi', 'Trans Nzoia', 'Turkana', 'Uasin Gishu', 'Vihiga', 'Wajir', 'West Pokot',
] as const;

export const PROJECT_STATUSES = ['active', 'on_hold', 'completed', 'archived'] as const;

// A beneficiary (the school or hospital a project is for) is separate from the client. Many projects have none.
export const PROJECT_ORGANISATION_ROLES = ['client', 'contractor', 'consultant', 'beneficiary'] as const;

export const PROJECT_MEMBER_STATUSES = ['active', 'ended'] as const;
/** How an outside representative is reached about an instruction: their own email and link, or only copied on a colleague's. */
export const EMAIL_DELIVERY_MODES = ['receives', 'copy_only'] as const;

export const RECORD_TYPES = ['site_visit', 'instruction', 'observation', 'document', 'progress_report', 'extension_request', 'suggestion'] as const;

/** Human-readable reference prefixes (Engineering Rule 10), e.g. SV-0012. */
export const RECORD_TYPE_PREFIXES = {
  site_visit: 'SV',
  instruction: 'INS',
  observation: 'OBS',
  document: 'DOC',
  progress_report: 'PRG',
  extension_request: 'EOT',
  suggestion: 'SUG',
} as const satisfies Record<(typeof RECORD_TYPES)[number], string>;

// ---- Stage 3: site operations -------------------------------------------

/** Who may see a record. Checked against the viewer's organisation role on the project. */
// An AUDIENCE, not a level. internal = PLENG only; contractor = PLENG and the contractor; client = PLENG and the client;
// all_parties = PLENG, the contractor and the client (the default for entries on a SIM page).
/** A client's suggestion: submitted, then the project manager accepts it, notes it, or declines it (with a reason). */
export const SUGGESTION_STATUSES = ['submitted', 'accepted', 'noted', 'declined'] as const;
export const SUGGESTION_DECISIONS = ['accepted', 'noted', 'declined'] as const;
/** What the project manager may answer now: approve it (an instruction is written from it) or close it with no instruction. 'noted' is an old answer that is still read, never given. */
export const SUGGESTION_ANSWERS = ['accepted', 'declined'] as const;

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
export const SITE_VISIT_STATUSES = ['scheduled', 'open', 'closed', 'requested', 'approved', 'rejected', 'completed', 'cancelled'] as const;
export const LEGACY_OPEN_VISIT_STATUSES = ['requested', 'approved'] as const;
export const LEGACY_CLOSED_VISIT_STATUSES = ['completed', 'rejected', 'cancelled'] as const;

/** The kinds of inspection a person may choose now. Older kinds stay valid in the database but are not offered. */
export const OFFERED_SITE_VISIT_TYPES = ['routine', 'random', 'stage_inspection', 'emergency', 'follow_up', 'final_inspection', 'client_visit'] as const;

/** The roles a person can be given on a project. A person's "usual role" is one of these: it only pre-fills the tick when a project is set up. */
export const ASSIGNABLE_PROJECT_ROLE_KEYS = ['project_manager', 'consultant', 'clerk_of_works', 'contractor_representative', 'client_representative', 'beneficiary_representative'] as const;

/** Roles that exist in old rows but may no longer be given to anyone. */
export const RETIRED_PROJECT_ROLE_KEYS = ['main_consultant_engineer'] as const;

export const ATTENDANCE_STATUSES = ['invited', 'attended', 'absent'] as const;

/** What the follow-up form records for an instruction from an earlier visit: how the work stands when the visit looked at it. */
export const FOLLOWUP_STATUSES = ['done', 'partly', 'not_started', 'blocked'] as const;
export type FollowupStatus = (typeof FOLLOWUP_STATUSES)[number];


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

// ---- Stage 4: evidence ----------------------------------------------------

/** Records that evidence (photos, documents) can be attached to. */
export const ATTACHMENT_ENTITY_TYPES = ['observation', 'instruction', 'document_revision', 'site_visit', 'progress_report', 'extension_request', 'suggestion'] as const;

export const ATTACHMENT_STATUSES = ['pending', 'uploaded', 'rejected'] as const;
// 'sim_page' is a photo of a page of the physical Site Instruction Manual, attached to a record.
export const ATTACHMENT_KINDS = ['evidence', 'sim_page'] as const;

// What a site record is about. Health and safety records default to high priority (Business rule, G9).
// ---- Stage 4 and 5B: documents, responses, user tokens -------------

export const DOCUMENT_CATEGORIES = [
  'architectural_drawing',
  'structural_drawing',
  'services_drawing',
  'specification',
  'contract',
  'tender_document',
  'test_certificate',
  'laboratory_report',
  'contractor_submission',
  'cow_report',
  'meeting_minutes',
  'completion_document',
  'other',
] as const;

export const REVISION_STATUSES = ['for_review', 'approved', 'superseded', 'rejected'] as const;

/** How a contractor told PLENG something that PLENG then recorded for them. */
export const RECORD_METHODS = ['phone_call', 'whatsapp', 'in_person', 'email_reply', 'other'] as const;
/** What the contractor can tell PLENG about an acknowledged instruction: it needs changing, more information, a different cost, or more time. */
export const REPLY_TYPES = ['revision', 'information', 'cost_change', 'time_change'] as const;
export const REPLY_STATUSES = ['pending', 'accepted', 'declined', 'needs_info'] as const;
export const REPLY_DECISIONS = ['accepted', 'declined', 'needs_info'] as const;
export type ReplyType = (typeof REPLY_TYPES)[number];
export type ReplyStatus = (typeof REPLY_STATUSES)[number];
export type ReplyDecision = (typeof REPLY_DECISIONS)[number];
export const RESPONSE_KINDS = ['response', 'clarification_request', 'clarification_reply', 'decline'] as const;

/** The things the platform tells PLENG's people about when something is stuck or late. */
export const ALERT_RULE_KEYS = ['unacknowledged', 'due_soon', 'overdue', 'verification_waiting', 'question_unanswered'] as const;
/** How a person is told about alerts: one email each morning, an email for each alert, or only in the bell. */
export const ALERT_DELIVERY_MODES = ['summary', 'each', 'bell'] as const;

/** How often the summary email comes: every morning there is something to say, or once a week. */
export const SUMMARY_FREQUENCIES = ['daily', 'weekly'] as const;

/** How a person's project emails are grouped in their mail app: one conversation per inspection, per project, or each on its own. */
export const THREAD_MODES = ['inspection', 'project', 'separate'] as const;
export const NOTIFICATION_CATEGORIES = ['instruction', 'suggestion', 'project', 'inspection'] as const;

/** An email waiting to go out, sent, given up on after its retries, or never needed (the person left or turned it off). */
export const DELIVERY_STATUSES = ['pending', 'sent', 'failed', 'skipped'] as const;

/** What an email link may be used for. Only reading for now; acknowledging and replying come later. */
export const ACCESS_LINK_PURPOSES = ['view'] as const;
export const ACCESS_LINK_RECORD_TYPES = ['instruction'] as const;

export const USER_TOKEN_PURPOSES = ['invite', 'password_reset'] as const;

export type OrganisationType = (typeof ORGANISATION_TYPES)[number];
export type UserStatus = (typeof USER_STATUSES)[number];
export type RoleScope = (typeof ROLE_SCOPES)[number];
export type ProjectLifecyclePhase = (typeof PROJECT_LIFECYCLE_PHASES)[number];
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type ProjectOrganisationRole = (typeof PROJECT_ORGANISATION_ROLES)[number];
export type EmailDeliveryMode = (typeof EMAIL_DELIVERY_MODES)[number];
export type ProjectMemberStatus = (typeof PROJECT_MEMBER_STATUSES)[number];
export type RecordType = (typeof RECORD_TYPES)[number];
export type Visibility = (typeof VISIBILITIES)[number];
export type SiteVisitType = (typeof SITE_VISIT_TYPES)[number];
export type SiteVisitStatus = (typeof SITE_VISIT_STATUSES)[number];

/** What a page of the Site Instruction Manual is ticked as being: a site report, site instructions, a site incident. Optional, any combination. */
export const SITE_REPORT_KINDS = ['site_report', 'site_instruction', 'site_incident'] as const;
export type SiteReportKind = (typeof SITE_REPORT_KINDS)[number];
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
export type InstructionStatus = (typeof INSTRUCTION_STATUSES)[number];
export type InstructionType = (typeof INSTRUCTION_TYPES)[number];
export type AttachmentEntityType = (typeof ATTACHMENT_ENTITY_TYPES)[number];
export type AttachmentStatus = (typeof ATTACHMENT_STATUSES)[number];
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];
export type RevisionStatus = (typeof REVISION_STATUSES)[number];
export type RecordMethod = (typeof RECORD_METHODS)[number];
export type AlertRuleKey = (typeof ALERT_RULE_KEYS)[number];
export type AlertDeliveryMode = (typeof ALERT_DELIVERY_MODES)[number];
export type ResponseKind = (typeof RESPONSE_KINDS)[number];
export type UserTokenPurpose = (typeof USER_TOKEN_PURPOSES)[number];

// ---- Wave 3: field reports, progress and extensions of time ----------------
// PROVISIONAL workflow. A report is written (draft), sent (submitted), then the project manager signs it off or returns it.
// Consultants recommend; they never decide. A signed-off report is locked: corrections go in a new report.
export const PROGRESS_REPORT_STATUSES = ['draft', 'submitted', 'returned', 'signed_off'] as const;
export type ProgressReportStatus = (typeof PROGRESS_REPORT_STATUSES)[number];

// A report request: the project manager asks the contractor or the clerk of works for a report. Nothing is scheduled by the system.
export const REPORT_KINDS = ['weekly', 'biweekly', 'monthly', 'special'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const REPORT_REQUEST_STATUSES = ['open', 'submitted', 'skipped', 'cancelled'] as const;
export type ReportRequestStatus = (typeof REPORT_REQUEST_STATUSES)[number];
/** Who a report may be requested from: the role on the project. */
export const REPORT_REQUEST_ROLES = ['contractor_representative', 'clerk_of_works'] as const;
export type ReportRequestRole = (typeof REPORT_REQUEST_ROLES)[number];

export const RECOMMENDATION_STANCES = ['agree', 'query'] as const;
export type RecommendationStance = (typeof RECOMMENDATION_STANCES)[number];

export const EXTENSION_STATUSES = ['requested', 'granted', 'declined', 'withdrawn'] as const;
export type ExtensionStatus = (typeof EXTENSION_STATUSES)[number];
