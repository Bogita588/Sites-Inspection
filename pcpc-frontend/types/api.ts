/** Shapes returned by the PCPC API (`/api/v1`). Kept in step with the backend by hand. */

export interface ApiErrorDetail {
  field?: string;
  message?: string;
}

export interface SessionUser {
  userId: string;
  organisationId: string;
  email: string;
  fullName: string;
  /** The person's own discipline (for example Architect), which new observations and instructions start with. */
  primaryDisciplineId?: string | null;
}

export type OrganisationRole = 'consultant' | 'contractor' | 'client' | 'beneficiary';

export interface Membership {
  projectId: string;
  /** Role key, for example `consultant` or `clerk_of_works`. */
  role: string;
  organisationRole: OrganisationRole;
  /** The discipline the person carries on this project, if one was set when they were added. */
  disciplineId?: string | null;
  permissions: string[];
}

export interface AccessSummary {
  systemRoles: string[];
  systemPermissions: string[];
  memberships: Membership[];
}

/** `GET /auth/me` */
export interface Session {
  user: SessionUser;
  access: AccessSummary;
}

/** Where a project stands. Not a sequence: some projects skip stages. */
export type ProjectPhase =
  | 'design_stage'
  | 'dr_submitted'
  | 'tendering'
  | 'pending_ter'
  | 're_tendering'
  | 'pending_ter_approval'
  | 'in_progress'
  | 'completed'
  | 'closed'
  | 'on_hold';
export type ProjectStatus = 'active' | 'on_hold' | 'completed' | 'archived';

export interface Project {
  id: string;
  /** The project's own alert switch, and the last day of a pause (alerts return the day after). */
  alertsEnabled?: boolean;
  alertsPausedUntil?: string | null;
  /** The project manager's email switches: the closing email to the contractor's people and to the client side, and the scheduling email to the team. */
  emailClosingContractor?: boolean;
  emailClosingClient?: boolean;
  emailScheduled?: boolean;
  reference: string;
  name: string;
  /** The project's name as a web address (kilimani-primary-school). */
  slug?: string;
  description: string | null;
  locationText: string | null;
  /** Who the project is for when that is not the client who pays, for example the school a foundation builds classrooms for. */
  beneficiary?: string | null;
  lifecyclePhase: ProjectPhase;
  status: ProjectStatus;
  plannedStartDate: string | null;
  plannedEndDate: string | null;
  /** The county, the client's own phase or batch ("10", "Western cluster"), and the planning budget in KES. The budget is sent only to PLENG. */
  county?: string | null;
  clientPhase?: string | null;
  budget?: string | null;
  createdAt: string;
  version: number;
}

/** One line of a project's phase history. Only PLENG sees it. */
export interface PhaseHistoryEntry {
  id: string;
  fromPhase: ProjectPhase | null;
  toPhase: ProjectPhase;
  /** The day the phase really began. */
  effectiveDate: string;
  note: string | null;
  changedByName: string | null;
  recordedAt: string;
}

export interface ProjectOrganisation {
  id: string;
  organisationId: string;
  organisationName: string;
  /** PLENG's own organisation is the default for a clerk of works. */
  organisationType?: OrganisationType;
  projectRole: OrganisationRole;
}

export interface ProjectDetail extends Project {
  organisations: ProjectOrganisation[];
}

export interface ProjectMember {
  id: string;
  userId: string;
  fullName: string;
  /** Optional label set by an administrator, such as Principal Engineer. */
  jobTitle?: string | null;
  email: string;
  role: string;
  organisationName: string;
  organisationRole: OrganisationRole;
  status: 'active' | 'ended';
  /** Outside representatives only: their own email and link about instructions, or only copied on a colleague's. */
  emailDelivery?: 'receives' | 'copy_only';
  /** The person has not yet set their password. */
  invitationPending?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Shared value lists. These mirror the backend's own constants.               */
/* -------------------------------------------------------------------------- */

/**
 * An AUDIENCE, not a level: internal = PLENG only; contractor = PLENG and the contractor; client = PLENG and the client
 * (not the contractor); all_parties = PLENG, the contractor and the client.
 */
export type Visibility = 'internal' | 'contractor' | 'client' | 'all_parties';

/** 'sim_page' = a photo of a page of the physical Site Instruction Manual. */
export type AttachmentKind = 'evidence' | 'sim_page';

/** The kinds of inspection that have a name. A person may also write a kind of their own ("Other"), so a kind is any short text. */
export type KnownSiteVisitType =
  | 'scheduled' | 'routine' | 'random' | 'emergency' | 'contractor_requested'
  | 'cow_requested' | 'stage_inspection' | 'follow_up' | 'final_inspection' | 'client_visit';
export type SiteVisitType = KnownSiteVisitType | (string & {});
/** An inspection's SIM page is open (everyone but the client writes on it) or closed (locked). The older values are for rows written before. */
export type SiteVisitStatus = 'scheduled' | 'open' | 'closed' | 'requested' | 'approved' | 'rejected' | 'completed' | 'cancelled';
export type AttendanceStatus = 'invited' | 'attended' | 'absent';

/** What a page of the Site Instruction Manual is ticked as being (optional, any combination). */
export type SiteReportKind = 'site_report' | 'site_instruction' | 'site_incident';

// The contractor submits finished work; the clerk of works verifies it on site (site_verified); the project manager closes it (completed).
// 'paused' is the instruction itself being paused. 'on_hold' is the old name, kept so old rows still read.
export type InstructionStatus =
  | 'draft' | 'issued' | 'acknowledged' | 'in_progress' | 'submitted_for_verification' | 'site_verified'
  | 'completed' | 'paused' | 'on_hold' | 'withdrawn' | 'reopened';
/** What an instruction is for. Required when one is written. A person may also write a type of their own ("Other"), so a type is any short text. */
export type KnownInstructionType =
  | 'defect_rectification' | 'design_clarification' | 'design_change' | 'hse_compliance' | 'quality_testing'
  | 'work_sequence' | 'suspension_hold' | 'site_logistics' | 'statutory_compliance';
export type InstructionType = KnownInstructionType | (string & {});
export type ResponseKind = 'response' | 'clarification_request' | 'clarification_reply' | 'decline';

export type AttachmentEntityType = 'observation' | 'instruction' | 'document_revision' | 'site_visit' | 'progress_report' | 'extension_request' | 'suggestion';

/* -------------------------------------------------------------------------- */
/* What the API actually returns (records hold IDs; names come from lookups).  */
/* Do not add fields here that the backend does not send.                      */
/* -------------------------------------------------------------------------- */

export interface ApiDiscipline {
  id: string;
  key: string;
  name: string;
  /** A short code for labels and filters, for example ARCH. */
  shortCode?: string | null;
  /** Only in the administrator's list: false once it is no longer offered. */
  isActive?: boolean;
}

export interface ApiSiteVisitAttendee {
  userId: string;
  attendance: AttendanceStatus;
}

export interface ApiSiteVisit {
  id: string;
  projectId: string;
  reference: string;
  visitType: SiteVisitType;
  status: SiteVisitStatus;
  purpose: string;
  locationText: string | null;
  constructionStage: string | null;
  scheduledAt: string | null;
  requestedBy: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  /** Why an emergency visit cannot wait. Present only for emergency visits. */
  emergencyReason?: string | null;
  /** The optional checklist at the top of the page. */
  reportKinds: SiteReportKind[];
  completedAt: string | null;
  /** When the contractor acknowledged the whole set of instructions from this inspection, and who. Null until they did. */
  acknowledgedAt?: string | null;
  acknowledgedByUserId?: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  attendees: ApiSiteVisitAttendee[];
}

export type ReplyType = 'revision' | 'information' | 'cost_change' | 'time_change';
export type ReplyStatus = 'pending' | 'accepted' | 'declined' | 'needs_info';
export type ReplyDecision = 'accepted' | 'declined' | 'needs_info';

/** A contractor's reply on an acknowledged instruction, who it is directed to, and what each of them decided. */
export interface ApiReply {
  id: string;
  type: ReplyType;
  body: string;
  amount: string | null;
  newDueDate: string | null;
  status: ReplyStatus;
  authorName: string;
  createdAt: string;
  reviewers: { userId: string; fullName: string; required: boolean; decision: ReplyDecision | null; note: string | null; decidedAt: string | null }[];
  /** May this person answer it now? */
  canDecide: boolean;
}

export type FollowupStatus = 'done' | 'partly' | 'not_started' | 'blocked';

/** The follow-up form of an inspection: one row per earlier instruction still open, and once the inspection is closed, its report. */
export interface ApiFollowup {
  visitStatus: SiteVisitStatus;
  canFill: boolean;
  fillerRole: 'clerk_of_works' | 'contractor' | null;
  rows: {
    instruction: { id: string; reference: string; title: string; status: InstructionStatus; dueDate: string | null };
    line: { status: FollowupStatus; note: string; filledByName: string; reportedByContractor: boolean; updatedAt: string } | null;
  }[];
}

export type SuggestionStatus = 'submitted' | 'accepted' | 'noted' | 'declined';

/** A client's suggestion. The project manager accepts, notes or declines it; it never becomes anything else by itself. */
export interface ApiSuggestion {
  id: string;
  projectId: string;
  reference: string;
  siteVisitId: string | null;
  description: string;
  locationText: string | null;
  status: SuggestionStatus;
  decisionReason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  /** The consultant the project manager directed to write the instruction (null: the project manager writes it). */
  writerId?: string | null;
  /** When PLENG wrote it for the client: who in the client's team it came from. */
  onBehalfOfName: string | null;
  visibility: Visibility;
  recordedBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface ApiObservation {
  id: string;
  projectId: string;
  reference: string;
  siteVisitId: string | null;
  description: string;
  locationText: string | null;
  disciplineId: string | null;
  visibility: Visibility;
  /** Where the note came from: the author's discipline, or their role when they have none. Set by the system. */
  sourceKey?: string | null;
  recordedBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface ApiInstruction {
  /** Does this instruction wait on the viewer? The same answer the sidebar's number is made from. */
  awaitingYou?: boolean;
  id: string;
  projectId: string;
  reference: string;
  siteVisitId: string | null;
  observationId: string | null;
  /** The accepted client suggestion this instruction was written from. */
  suggestionId?: string | null;
  title: string;
  body: string;
  dueDate: string | null;
  status: InstructionStatus;
  disciplineId: string | null;
  assignedProjectOrganisationId: string | null;
  visibility: Visibility;
  /** The earlier instruction this one follows up. */
  followsInstructionId?: string | null;
  /** Null only on an instruction written before types existed. */
  instructionType?: InstructionType | null;
  createdBy: string;
  issuedBy: string | null;
  issuedAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  /** How many times it was amended after being issued. */
  amendmentCount?: number;
  isOverdue: boolean;
}

export interface ApiInstructionResponse {
  id: string;
  instructionId: string;
  projectId: string;
  kind: ResponseKind;
  body: string;
  authorUserId: string;
  /** Set when PLENG wrote it down for the contractor: who, how it was said, and when. */
  recordedByName?: string | null;
  recordedMethod?: string | null;
  happenedAt?: string | null;
  createdAt: string;
}


/** One line of a record's audit history (`/history` endpoints). */
export interface ApiHistoryEntry {
  at: string;
  action: string;
  actorUserId: string | null;
  from: string | null;
  to: string | null;
  comment: string | null;
  /** Set when the person acted through a link in an email instead of signing in. */
  via?: string | null;
  /** Set when PLENG wrote it down for the contractor. */
  recorded?: { byName: string; method: string; happenedAt: string } | null;
}

/**
 * What a photo carries once the server has made its smaller sizes: links to show it (the same address for a while, so the browser can
 * keep it), its true size, and a ThumbHash (a blurred preview). All absent for a photo that is not processed yet, which is shown at full size.
 */
export interface ImageLinks {
  thumbUrl?: string;
  mediumUrl?: string;
  largeUrl?: string;
  width?: number | null;
  height?: number | null;
  placeholder?: string | null;
}

export interface ApiAttachment extends ImageLinks {
  id: string;
  projectId: string;
  entityType: AttachmentEntityType;
  kind?: AttachmentKind;
  simPageNumber?: number | null;
  /** Who signed a page of the paper manual, as written on it. All optional. */
  signatoryName?: string | null;
  signatoryOrganisation?: string | null;
  signatoryRole?: string | null;
  /** The date of the signature or acknowledgement (YYYY-MM-DD). */
  signedOn?: string | null;
  entityId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  /** What the person who took the photo wrote for it. */
  caption?: string | null;
  status: 'pending' | 'uploaded' | 'rejected';
  uploadedBy: string;
  confirmedAt: string | null;
  createdAt: string;
}

export type FileFolderKey = 'observations' | 'instructions' | 'reports_contractor' | 'reports_clerk_of_works' | 'sim_pages' | 'suggestions';
export interface ApiFolderCount { key: FileFolderKey; count: number }
export interface ApiFolderFile extends ApiAttachment {
  record: { type: AttachmentEntityType; id: string; reference: string | null; label: string | null; visitId: string | null };
}
export interface ApiFolderFiles { items: ApiFolderFile[]; total: number }

/** An observation or suggestion a manager took off the project. It can be brought back at any time. */
export interface ApiRemovedRecord {
  kind: 'observation' | 'suggestion';
  id: string;
  reference: string;
  description: string;
  deletedAt: string;
  recordedByName: string;
}

/** A file a manager took down, which can be brought back until restorableUntil. */
export interface ApiRemovedFile {
  id: string;
  entityType: AttachmentEntityType;
  entityId: string;
  originalFilename: string;
  mimeType: string;
  deletedAt: string;
  restorableUntil: string;
  uploadedByName: string;
}

export interface UploadTicket {
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresInSeconds: number;
}

export interface DownloadTicket {
  url: string;
  filename: string;
  mimeType: string;
  expiresInSeconds: number;
}

/* -------------------------------------------------------------------------- */
/* Administration: organisations, users, one-time links                        */
/* -------------------------------------------------------------------------- */

export type OrganisationType = 'pleng' | 'client' | 'contractor' | 'other';
export type UserStatus = 'invited' | 'active' | 'disabled';

export interface ApiOrganisation {
  id: string;
  name: string;
  type: OrganisationType;
  registrationNumber: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  version: number;
  hasLogo?: boolean;
  /** People who are active or invited, and projects the organisation is on. Only the list carries them. */
  peopleCount?: number;
  projectCount?: number;
}

export interface ApiUser {
  id: string;
  organisationId: string;
  organisationName: string;
  email: string;
  fullName: string;
  phone: string | null;
  /** Optional label set by an administrator. It carries no permissions. */
  jobTitle?: string | null;
  primaryDisciplineId?: string | null;
  /** The role they usually hold on a project. It only pre-fills the tick when a team is chosen. */
  usualRoleKey?: string | null;
  /** Platform roles such as ict_admin. */
  systemRoles?: string[];
  status: UserStatus;
  hasPassword: boolean;
  lastLoginAt: string | null;
  lockedUntil: string | null;
  createdAt: string;
}

/** A link token the backend returns exactly once (an invitation or a password reset). */
export interface OneTimeLink {
  token: string;
  expiresAt: string;
  /** True when the server emailed the link to the person from PLENG's account emails. */
  emailed?: boolean;
}

export interface ApiUserMembership {
  projectId: string;
  projectReference: string;
  projectName: string;
  roleKey: string;
  roleName: string;
  organisationRole: string;
}
export interface ApiUserDetail extends ApiUser {
  memberships: ApiUserMembership[];
}

export interface InviteResult {
  user: ApiUser;
  invite: OneTimeLink;
}

/* -------------------------------------------------------------------------- */
/* Documents                                                                   */
/* -------------------------------------------------------------------------- */

export type DocumentCategory =
  | 'architectural_drawing' | 'structural_drawing' | 'services_drawing' | 'specification'
  | 'contract' | 'tender_document' | 'test_certificate' | 'laboratory_report' | 'contractor_submission'
  | 'cow_report' | 'meeting_minutes' | 'completion_document' | 'other';
export type RevisionStatus = 'for_review' | 'approved' | 'superseded' | 'rejected';

export interface ApiDocumentRevision {
  id: string;
  documentId: string;
  projectId: string;
  revisionNumber: number;
  revisionLabel: string | null;
  status: RevisionStatus;
  isCurrent: boolean;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionComment: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface ApiDocument {
  id: string;
  projectId: string;
  reference: string;
  category: DocumentCategory;
  title: string;
  disciplineId: string | null;
  visibility: Visibility;
  lastRevisionNumber: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  /** The approved, in-force revision. Null until one is approved. */
  currentRevision: ApiDocumentRevision | null;
  /** All revisions, newest first. Only on the single-document response and on create. */
  revisions?: ApiDocumentRevision[];
}


/* --------------------------- the Site Instruction Manual (SIM) --------------------------- */

/** One row of a project's SIM: an inspection, with how much was recorded on its page (counted for the viewer's audience). */
export interface ApiSimIndexEntry extends ApiSiteVisit {
  counts: { observations: number; instructions: number; suggestions?: number; pages: number };
  /** How many instructions written on this inspection wait on the viewer. */
  awaitingYou?: number;
  /** The first photo of the paper manual, shown as the inspection's cover. Null until a page is filed. */
  coverAttachmentId: string | null;
  /** Links to the cover's smaller sizes, when it has them. */
  coverLinks?: ImageLinks | null;
  /** Whether THIS person may write on the page right now. */
  canWrite: boolean;
  /** Whether THIS person may close the inspection right now (the project manager, while it is open). */
  canClose: boolean;
  /** A planned inspection: may THIS person start it on site, or cancel it? */
  canStart?: boolean;
  canCancel?: boolean;
}

/** One inspection's SIM page. */
export interface ApiSimPage {
  visit: ApiSiteVisit;
  canWrite: boolean;
  /** May this person add a suggestion to this page right now? The client side may, though they write nothing else on it. */
  canSuggest?: boolean;
  canClose: boolean;
  /** May this person file or correct pages of the paper manual right now? */
  canFilePages: boolean;
  /** Why the page cannot be written on right now. Null when it can. */
  lockedReason: string | null;
  entries: { observations: ApiObservation[]; instructions: ApiInstruction[]; suggestions?: ApiSuggestion[] };
  /** The files of each entry, by the entry's id (an entry with no files has no key). */
  attachments?: Record<string, ApiAttachment[]>;
  /** Files attached to the inspection itself (for example a photo of the paper page). */
  files: ApiAttachment[];
}

/* ------------------------ field reports, progress and time ------------------------ */

export type ReportStatus = 'draft' | 'submitted' | 'returned' | 'signed_off';
export type RecommendationStance = 'agree' | 'query';
export type ExtensionStatus = 'requested' | 'granted' | 'declined' | 'withdrawn';
/** What the server says this person may do with a report right now. */
export type ReportAction = 'edit' | 'submit' | 'recommend' | 'sign_off' | 'return';

export interface WorkItem {
  name: string;
  percent: number;
}

/**
 * A field report. The submitter's percentage is REPORTED; the project manager's own, set at sign-off, is VERIFIED. Both are kept.
 */
export type ReportKind = 'weekly' | 'biweekly' | 'monthly' | 'special';
export type ReportRequestStatus = 'open' | 'submitted' | 'skipped' | 'cancelled';
export type ReportRequestRole = 'contractor_representative' | 'clerk_of_works';

/** A request from the project manager for a report. `overdue` is worked out by the server from the due date. */
export interface ApiReportRequest {
  id: string;
  projectId: string;
  requestedFromRole: ReportRequestRole;
  kind: ReportKind;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  note: string | null;
  status: ReportRequestStatus;
  skipReason: string | null;
  overdue: boolean;
  /** The report written for it, when the viewer may see it. */
  report: { id: string; reference: string; status: ReportStatus } | null;
  createdBy: string;
  createdAt: string;
  version: number;
}

export interface ApiProgressReport {
  id: string;
  projectId: string;
  reference: string;
  authorOrganisationRole: OrganisationRole;
  /** The request this report answers, when it was asked for. */
  requestId?: string | null;
  periodStart: string;
  periodEnd: string;
  narrative: string;
  reportedPercent: number | null;
  workItems: WorkItem[];
  delaysConstraints: string | null;
  status: ReportStatus;
  visibility: Visibility;
  verifiedPercent: number | null;
  verificationReason: string | null;
  /** Why it was returned. */
  decisionReason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  submittedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  /** Set on the structured weekly report (clerk of works); null or missing on the older free-text reports. */
  templateVersion?: number | null;
  weekNumber?: number | null;
  documentNumber?: string | null;
  content?: ReportContent;
}

export type SectionKey =
  | 'intro' | 'activities' | 'summary' | 'materials' | 'qualityChecks' | 'qualityAssurance' | 'instructions' | 'visitors' | 'matters'
  | 'labour' | 'weather' | 'ehsTraining' | 'hazards' | 'ppe' | 'emergencyPlan' | 'incidents' | 'photos'
  | 'meetings' | 'rfis' | 'variations' | 'equipment' | 'targets';
export type SectionStatus = 'not_started' | 'in_progress' | 'complete';
export type SectionData = Record<string, unknown>;
export interface ReportContent {
  sections: Partial<Record<SectionKey, SectionData>>;
  saved: SectionKey[];
}
export interface TargetLine { id: string; name: string; percent: number | null; previousTarget: number | null; deviation: number | null; nextTarget: number | null }
export interface ReportDerived {
  photoCount: number;
  labour: { perDay: { date: string; total: number; men: number; women: number; pwd: number; plant: number }[]; week: { total: number; men: number; women: number; pwd: number }; visitorCount: number };
  incidents: { thisWeek: Record<string, number>; toDate: Record<string, number> };
  /** Per activity: last week's target, this week's progress, the gap, and the target typed for next week. */
  targets?: TargetLine[];
  /** What PCPC already knows about the week: instructions issued and inspections closed during the period. */
  instructionsIssued: { id: string; reference: string; title: string; issuedAt: string }[];
  inspectionsClosed: { id: string; reference: string; purpose: string; closedAt: string }[];
}
export interface ApiReportTemplate {
  version: number;
  sections: { key: SectionKey; number: string; title: string; kind: string; source: 'typed' | 'carried'; required: boolean; optional?: boolean }[];
  /** The optional sections the project manager may switch on, and the keys that are on now. */
  optional?: { key: SectionKey; number: string; title: string }[];
  enabled?: SectionKey[];
  choices: { incidentCategories: string[]; weather: string[]; ppeStates: string[] };
}

export interface ApiRecommendation {
  id: string;
  reportId: string;
  userId: string;
  stance: RecommendationStance;
  comment: string | null;
  createdAt: string;
}

export interface ApiProgressReportDetail extends ApiProgressReport {
  /** For PLENG only: the contractor and the client always get an empty list. */
  recommendations: ApiRecommendation[];
  actions: ReportAction[];
  /** Structured reports only: where each section stands, and the numbers the server works out. */
  completeness?: Record<SectionKey, SectionStatus>;
  derived?: ReportDerived;
}

export interface ReportPayload {
  requestId?: string;
  /** Start the structured weekly report (clerk of works). */
  structured?: boolean;
  periodStart: string;
  periodEnd: string;
  narrative: string;
  reportedPercent?: number;
  workItems: WorkItem[];
  delaysConstraints?: string;
}

export interface ApiExtension {
  id: string;
  projectId: string;
  reference: string;
  requestedBy: string;
  requestedDays: number;
  reason: string;
  status: ExtensionStatus;
  visibility: Visibility;
  /** What was granted, which may differ from what was asked. */
  grantedDays: number | null;
  decisionReason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  version: number;
}

/** The figures on a project's page: what the plan says, what was reported, what the project manager verified, and time granted. */
export interface ApiProgressSummary {
  originalStartDate: string | null;
  originalEndDate: string | null;
  plannedPercent: number | null;
  reported: { reportId: string; reference: string; percent: number | null; periodEnd: string; submittedAt: string | null; byName: string | null; byOrganisationRole: OrganisationRole } | null;
  verified: { reportId: string; reference: string; percent: number | null; periodEnd: string; signedOffAt: string | null; signedOffByName: string | null } | null;
  extension: { grantedDays: number; extendedEndDate: string | null; /** Null for people who may not see requests. */ pending: number | null };
}

/* ------------------------------ the first page: schedule and what waits on me ------------------------------ */

/** One open inspection on the person's schedule, with the project it belongs to. */
export interface ApiOverviewInspection {
  id: string;
  projectId: string;
  projectName: string;
  projectReference: string;
  reference: string;
  visitType: SiteVisitType;
  status: SiteVisitStatus;
  purpose: string;
  locationText: string | null;
  /** Null when the inspection has no date: it is simply open. */
  scheduledAt: string | null;
  createdAt: string;
}

/** What the first page needs to know about one project: the person's role there, and what is open or waiting on them. */
export interface ApiOverviewProject {
  projectId: string;
  /** Null for someone who sees the project without being on it (the main consultant). */
  role: string | null;
  organisationRole: OrganisationRole | null;
  openInspections: number;
  /** Instructions waiting on THIS person, by their role: the contractor to act, the clerk of works to verify, the project manager to close. */
  awaitingYou: number;
}

export interface ApiOverview {
  projects: ApiOverviewProject[];
  inspections: ApiOverviewInspection[];
}

/** The management view across projects (the main consultant sees all, a project manager their own). All figures are worked out on the server. */
export interface ApiOversightInstruction {
  instructionId: string;
  reference: string;
  title: string;
  projectId: string;
  projectReference: string;
  projectName: string;
  contractor: string | null;
}
export interface ApiOversightStep {
  waitingNow: number;
  oldestDays: number;
  medianHoursThisMonth: number | null;
  finishedThisMonth: number;
}
export interface ApiOversight {
  month: string;
  projectsCovered: number;
  generatedAt: string;
  overdue: {
    total: number;
    projects: { projectId: string; reference: string; name: string; count: number; oldestDays: number }[];
    worst: (ApiOversightInstruction & { dueDate: string; status: string; daysLate: number })[];
  };
  contractors: { contractor: string; issued: number; medianHoursToAcknowledge: number | null; medianHoursToSubmit: number | null; unacknowledgedNow: number; sentBack: number }[];
  verification: {
    clerkOfWorks: ApiOversightStep;
    projectManager: ApiOversightStep;
    oldest: (ApiOversightInstruction & { waitingOn: 'clerk_of_works' | 'project_manager'; daysWaiting: number })[];
  };
  monthly: { projectId: string; reference: string; name: string; issued: number; closed: number; sentBack: number; openNow: number; previous: { issued: number; closed: number } }[];
}

/** One message in the person's inbox. The page it opens is worked out from the event, not stored. */
export interface ApiNotification {
  id: string;
  projectId: string;
  /** Which project the notice is about, so a notice is never only a code. */
  projectName?: string;
  projectReference?: string;
  /** The name used in the project's web address. */
  projectSlug?: string;
  category: string;
  /** What happened, for example "instruction.submitted". */
  event: string;
  entityType: string;
  entityId: string;
  title: string;
  body: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface ApiInbox {
  unreadCount: number;
  items: ApiNotification[];
}

/** System-wide settings. Email is off until an administrator turns it on. */
export interface ApiSettings {
  email: {
    enabled: boolean;
    updatedAt: string | null;
    updatedBy: string | null;
    /** The mail service the administrator chose (null: whichever is set up). */
    provider: 'google' | 'mailgun' | null;
    fromName: string;
    /** Who replies go to when an email names nobody. */
    replyToFallback: string;
    /** Which mail services are set up on the server, and the one in use now. */
    available: { google: boolean; mailgun: boolean };
    active: 'google' | 'mailgun' | null;
  };
}

/** What a person wants by email, one switch per kind of message. No saved choice means on. */
export interface ApiNotificationPreference {
  category: string;
  label: string;
  emailEnabled: boolean;
}

/* ---------------------------------- the calendar ---------------------------------- */

export interface ApiCalendarProject {
  id: string;
  reference: string;
  name: string;
  /** Planned dates, YYYY-MM-DD. Null until the project has them. */
  start: string | null;
  plannedEnd: string | null;
  /** The planned end moved on by the extension days granted (the same as plannedEnd when there are none). */
  revisedEnd: string | null;
  extensionDays: number;
}
export interface ApiCalendarEvent {
  kind: 'inspection' | 'instruction_due' | 'inspection_done' | 'instruction_done';
  /** An inspection: the moment it is scheduled for. A deadline: the day it falls due (YYYY-MM-DD). */
  date: string;
  projectId: string;
  entityId: string;
  reference: string;
  title: string;
  status: string;
  detail: string | null;
  /** Past its date and still open. */
  overdue: boolean;
}
export interface ApiCalendar {
  from: string;
  to: string;
  projects: ApiCalendarProject[];
  events: ApiCalendarEvent[];
}

/* -------------------------------------------------------------------------- */
/* Administration                                                              */
/* -------------------------------------------------------------------------- */

export interface ApiAdminOverview {
  generatedAt: string;
  people: { invited?: number; active?: number; disabled?: number; locked: number };
  projects: { byStatus: Record<string, number>; activeByPhase: Record<string, number> };
  organisations: Record<string, number>;
  email: { enabled: boolean; waiting: number; last24h: Record<string, number> };
  attention: {
    staleInvites: { id: string; fullName: string; email: string; invitedAt: string }[];
    lockedAccounts: { id: string; fullName: string; email: string; lockedUntil: string | null }[];
    failedEmails: number;
    projectsWithoutManager: { id: string; reference: string; name: string }[];
    projectsWithoutClerk: { id: string; reference: string; name: string }[];
  };
  activity: { id: string; occurredAt: string; action: string; entityType: string; entityId: string; projectId: string | null; actorName: string | null }[];
  staleInviteDays: number;
}

export interface ApiAuditEntry {
  id: string;
  occurredAt: string;
  actorUserId: string | null;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string;
  projectId: string | null;
  projectReference: string | null;
  projectName: string | null;
  previousValue: unknown;
  newValue: unknown;
  reason: string | null;
  requestId: string | null;
}
export interface ApiAuditPage {
  items: ApiAuditEntry[];
  total: number;
}
export interface ApiAuditFilters {
  q?: string;
  action?: string;
  entityType?: string;
  actorUserId?: string;
  projectId?: string;
  /** Days, YYYY-MM-DD. */
  from?: string;
  to?: string;
}

export interface ApiAdminProject {
  id: string;
  reference: string;
  name: string;
  status: string;
  lifecyclePhase: string;
  plannedStartDate: string | null;
  plannedEndDate: string | null;
  managerName: string | null;
  teamSize: number;
  openInstructions: number;
  lateInstructions: number;
  needsManager: boolean;
}

export type EmailStatus = 'pending' | 'sent' | 'failed' | 'skipped';

export interface ApiEmailRow {
  id: string;
  status: EmailStatus;
  attempts: number;
  nextAttemptAt: string | null;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
  recipientName: string;
  recipientEmail: string;
  title: string;
  event: string;
  projectId: string | null;
}

export interface ApiEmailPage {
  items: ApiEmailRow[];
  total: number;
  byStatus: Record<string, number>;
}

/** What happened when several people were put on a project at once. */
export interface TeamResult {
  added: { userId: string; fullName: string; roleKey: string; memberId: string }[];
  skipped: { userId: string; fullName: string; reason: string }[];
  organisationsAdded: { organisationId: string; organisationName: string; projectRole: OrganisationRole }[];
}

/* ------------------------------ a project's Overview page ------------------------------ */

export type OverviewViewKind = 'project_manager' | 'consultant' | 'clerk_of_works' | 'contractor' | 'lead' | 'client' | 'other';

export interface ApiWaitingItem {
  kind: 'instruction' | 'report' | 'request' | 'extension' | 'suggestion';
  id: string;
  reference: string | null;
  title: string;
  status: string | null;
  dueDate: string | null;
  overdue: boolean;
}

export interface ApiActivityEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  reference: string | null;
  title: string | null;
  actorName: string | null;
  occurredAt: string;
}

/** Every part is null when the person may not see it: the screen then leaves it out. All figures are worked out on the server. */
export interface ApiProjectOverview {
  view: OverviewViewKind;
  /** For the project manager only: a quiet suggestion that the phase may be out of date. Nothing changes until they decide. */
  phaseNudge: { suggestedPhase: ProjectPhase; reason: string } | null;
  banner: { id: string; reference: string; purpose: string; scheduledAt: string | null; more: number } | null;
  waiting: { total: number; items: ApiWaitingItem[] } | null;
  overdue: { instructions: number; requests: number } | null;
  progress: ApiProgressSummary | null;
  reports: {
    openRequests: number;
    overdueRequests: number;
    awaitingSignOff: number;
    signedOff: number;
    latest: { id: string; reference: string; status: ReportStatus; periodStart: string; periodEnd: string } | null;
  } | null;
  instructions: {
    total: number;
    overdue: number;
    groups: { issued: number; inProgress: number; awaitingVerification: number; completed: number; paused: number };
  } | null;
  latest: { id: string; reference: string; title: string; status: InstructionStatus; dueDate: string | null }[] | null;
  inspections: { open: number; observations: number; lastClosedAt: string | null } | null;
  activity: ApiActivityEntry[];
}

/* ------------------------------ email links ------------------------------ */

/** A file on the page an email link opens. It carries its own short-lived address, so no sign-in is needed to open it. */
export interface ApiLinkFile {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  images: ImageLinks | null;
  downloadUrl: string;
}

export interface ApiLinkInstruction {
  id: string;
  reference: string;
  title: string;
  body: string;
  status: string;
  statusLabel: string;
  typeLabel: string | null;
  dueDate: string | null;
  isOverdue: boolean;
  issuedAt: string | null;
  issuedByName: string | null;
  /** Set once the instruction is closed: the last day the link opens it (YYYY-MM-DD). */
  linkEndsOn: string | null;
}

export type ApiLinkView =
  | { state: 'invalid' }
  | { state: 'revoked' | 'expired'; projectName: string }
  | {
      state: 'valid';
      contactName: string;
      project: { name: string; reference: string };
      instruction: ApiLinkInstruction;
      files: ApiLinkFile[];
      /** Who acknowledged the instruction and when; null while nobody has. One person's acknowledgement counts for the whole organisation. */
      acknowledgedBy: { name: string; at: string; recordedByName?: string | null; recordedMethod?: string | null; happenedAt?: string | null } | null;
      conversation: ApiLinkMessage[];
      actions: { available: LinkAction[]; blockedReason: string | null };
    };

export type LinkAction = 'acknowledge' | 'start_work' | 'submit_work' | 'ask_question' | 'respond';

export interface ApiLinkMessage {
  id: string;
  kind: string;
  body: string;
  authorName: string;
  at: string;
  fromYou: boolean;
  recordedByName?: string | null;
  recordedMethod?: string | null;
  happenedAt?: string | null;
}

/** One person who has been sent a link to an instruction, as the project manager sees them. */
export interface ApiLinkContact {
  userId: string;
  fullName: string;
  email: string;
  roleKey: string | null;
  hasAccount: boolean;
  linksSent: number;
  workingLinks: number;
  lastSentAt: string | null;
  lastOpenedAt: string | null;
  openCount: number;
}

/* ----------------------- guest pages (contractor, client, beneficiary) ----------------------- */

export type GuestAudience = 'contractor' | 'client' | 'beneficiary' | 'clerk';

export interface ApiGuestSuggestion {
  id: string;
  reference: string;
  description: string;
  status: string;
  decisionReason: string | null;
  createdAt: string;
}

export type ApiGuestView =
  | { state: 'invalid' }
  | { state: 'revoked' | 'expired'; projectName: string }
  | {
      state: 'valid';
      contactName: string;
      audience: GuestAudience;
      expiresAt: string;
      project: { name: string; reference: string };
      inspection: { id: string; reference: string; purpose: string; status: string };
      instructions: { id: string; reference: string; title: string; body: string; status: string; statusLabel: string; dueDate: string | null; actions: string[]; photoCount: number; thread: { id: string; kind: string; body: string; fromYou: boolean; createdAt: string }[] }[];
      suggestions: ApiGuestSuggestion[];
      yourSuggestions: ApiGuestSuggestion[];
    };

/** One guest page as the project manager sees it. The link itself is shown only when the page is made; it is not stored. */
export interface ApiGuestPage {
  id: string;
  recipientUserId: string;
  recipientName: string;
  recipientEmail: string;
  audience: GuestAudience;
  expiresAt: string;
  createdAt: string;
  revokedAt: string | null;
  lastOpenedAt: string | null;
  openCount: number;
  state: 'valid' | 'revoked' | 'expired';
}

export interface ApiCreatedGuestPage {
  id: string;
  token: string;
  audience: GuestAudience;
  recipientName: string;
  expiresAt: string;
}
