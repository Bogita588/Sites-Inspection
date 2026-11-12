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
}

export type OrganisationRole = 'consultant' | 'contractor' | 'client';

export interface Membership {
  projectId: string;
  /** Role key, for example `consultant` or `clerk_of_works`. */
  role: string;
  organisationRole: OrganisationRole;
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

export type ProjectPhase = 'scoping' | 'design' | 'tendering' | 'implementation' | 'completion';
export type ProjectStatus = 'active' | 'on_hold' | 'completed' | 'archived';

export interface Project {
  id: string;
  reference: string;
  name: string;
  description: string | null;
  locationText: string | null;
  lifecyclePhase: ProjectPhase;
  status: ProjectStatus;
  plannedStartDate: string | null;
  plannedEndDate: string | null;
  createdAt: string;
  version: number;
}

export interface ProjectOrganisation {
  id: string;
  organisationId: string;
  organisationName: string;
  projectRole: OrganisationRole;
}

export interface ProjectDetail extends Project {
  organisations: ProjectOrganisation[];
}

export interface ProjectMember {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  role: string;
  organisationName: string;
  organisationRole: OrganisationRole;
  status: 'active' | 'ended';
}

/* -------------------------------------------------------------------------- */
/* Shared value lists. These mirror the backend's own constants.               */
/* -------------------------------------------------------------------------- */

/**
 * An AUDIENCE, not a level: internal = PLENG only; contractor = PLENG and the contractor; client = PLENG and the client
 * (not the contractor); all_parties = PLENG, the contractor and the client.
 */
export type Visibility = 'internal' | 'contractor' | 'client' | 'all_parties';

/** What a record is about. Health and safety defaults to high priority. */
export type RecordCategory = 'general' | 'quality' | 'health_safety' | 'design' | 'progress' | 'other';

/** 'sim_page' = a photo of a page of the physical Site Instruction Manual. */
export type AttachmentKind = 'evidence' | 'sim_page';

export type SiteVisitType =
  | 'scheduled' | 'routine' | 'random' | 'emergency' | 'contractor_requested'
  | 'cow_requested' | 'stage_inspection' | 'follow_up' | 'final_inspection';
export type SiteVisitStatus = 'requested' | 'approved' | 'rejected' | 'completed' | 'cancelled';
export type AttendanceStatus = 'invited' | 'attended' | 'absent';

export type InstructionPriority = 'low' | 'medium' | 'high' | 'critical';
export type InstructionStatus =
  | 'draft' | 'issued' | 'acknowledged' | 'in_progress' | 'submitted_for_verification'
  | 'completed' | 'on_hold' | 'withdrawn' | 'reopened';
export type ResponseKind = 'response' | 'clarification_request' | 'clarification_reply';

export type DefectSeverity = 'low' | 'medium' | 'high' | 'critical';
export type DefectStatus =
  | 'open' | 'assigned' | 'in_progress' | 'submitted_for_verification' | 'closed' | 'reopened';

export type AttachmentEntityType = 'observation' | 'instruction' | 'defect' | 'document_revision' | 'site_visit' | 'progress_report' | 'extension_request';

/* -------------------------------------------------------------------------- */
/* What the API actually returns (records hold IDs; names come from lookups).  */
/* Do not add fields here that the backend does not send.                      */
/* -------------------------------------------------------------------------- */

export interface ApiDiscipline {
  id: string;
  key: string;
  name: string;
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
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  attendees: ApiSiteVisitAttendee[];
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
  category?: RecordCategory;
  /** Marked for the quantity surveyor: affects the BOQ / has a financial impact. */
  affectsBoq?: boolean;
  recordedBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface ApiInstruction {
  id: string;
  projectId: string;
  reference: string;
  siteVisitId: string | null;
  observationId: string | null;
  title: string;
  body: string;
  priority: InstructionPriority;
  dueDate: string | null;
  status: InstructionStatus;
  disciplineId: string | null;
  assignedProjectOrganisationId: string | null;
  visibility: Visibility;
  category?: RecordCategory;
  /** Marked for the quantity surveyor: affects the BOQ / has a financial impact. */
  affectsBoq?: boolean;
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
  createdAt: string;
}

export interface ApiLinkedInstruction {
  id: string;
  reference: string;
  title: string;
  status: InstructionStatus;
}

export interface ApiDefect {
  id: string;
  projectId: string;
  reference: string;
  title: string;
  description: string;
  locationText: string | null;
  disciplineId: string | null;
  severity: DefectSeverity;
  status: DefectStatus;
  visibility: Visibility;
  category?: RecordCategory;
  /** Marked for the quantity surveyor: affects the BOQ / has a financial impact. */
  affectsBoq?: boolean;
  siteVisitId: string | null;
  observationId: string | null;
  assignedProjectOrganisationId: string | null;
  assignedToUserId: string | null;
  dueDate: string | null;
  identifiedBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  isOverdue: boolean;
  /** Only on the single-defect response. */
  linkedInstructions?: ApiLinkedInstruction[];
}

/** One line of a record's audit history (`/history` endpoints). */
export interface ApiHistoryEntry {
  at: string;
  action: string;
  actorUserId: string | null;
  from: string | null;
  to: string | null;
  comment: string | null;
}

export interface ApiAttachment {
  id: string;
  projectId: string;
  entityType: AttachmentEntityType;
  kind?: AttachmentKind;
  simPageNumber?: number | null;
  entityId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  status: 'pending' | 'uploaded' | 'rejected';
  uploadedBy: string;
  confirmedAt: string | null;
  createdAt: string;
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
}

export interface ApiUser {
  id: string;
  organisationId: string;
  organisationName: string;
  email: string;
  fullName: string;
  phone: string | null;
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
}

export interface InviteResult {
  user: ApiUser;
  invite: OneTimeLink;
}

/* -------------------------------------------------------------------------- */
/* Documents                                                                   */
/* -------------------------------------------------------------------------- */

export type DocumentCategory =
  | 'architectural_drawing' | 'structural_drawing' | 'services_drawing' | 'specification' | 'boq'
  | 'contract' | 'tender_document' | 'test_certificate' | 'laboratory_report' | 'contractor_submission'
  | 'cow_report' | 'meeting_minutes' | 'variation_document' | 'valuation_document' | 'completion_document' | 'other';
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

/** One row of a project's SIM: a visit, with how much was recorded on its page (counted for the viewer's audience). */
export interface ApiSimIndexEntry extends ApiSiteVisit {
  counts: { observations: number; defects: number; instructions: number };
  /** Whether THIS person may write on the page right now. */
  canWrite: boolean;
}

/** One visit's SIM page. */
export interface ApiSimPage {
  visit: ApiSiteVisit;
  canWrite: boolean;
  /** Why the page cannot be written on right now. Null when it can. */
  lockedReason: string | null;
  entries: { observations: ApiObservation[]; defects: ApiDefect[]; instructions: ApiInstruction[] };
  /** The files of each entry, by the entry's id (an entry with no files has no key). */
  attachments?: Record<string, ApiAttachment[]>;
  /** Files attached to the visit itself (for example a photo of the paper page). */
  files: ApiAttachment[];
}

export interface SimObservationPayload {
  ref?: string;
  description: string;
  locationText?: string;
  disciplineKey?: string;
  visibility: Visibility;
  category: RecordCategory;
  affectsBoq: boolean;
}

export interface SimDefectPayload {
  ref?: string;
  title: string;
  description: string;
  locationText?: string;
  severity?: DefectSeverity;
  dueDate?: string;
  disciplineKey?: string;
  visibility: Visibility;
  category: RecordCategory;
  affectsBoq: boolean;
  observationRef?: string;
}

export interface SimInstructionPayload {
  ref?: string;
  title: string;
  body: string;
  priority?: InstructionPriority;
  dueDate?: string;
  disciplineKey?: string;
  assignedProjectOrganisationId?: string;
  visibility: Visibility;
  category: RecordCategory;
  affectsBoq: boolean;
  issueNow: boolean;
  observationRef?: string;
  defectRefs: string[];
}

export interface SimSavePayload {
  observations: SimObservationPayload[];
  defects: SimDefectPayload[];
  instructions: SimInstructionPayload[];
}

/** What the server created, each item carrying the name (ref) the device gave it, so files can be attached to the right one. */
export interface SimSaveResult {
  siteVisitId: string;
  created: {
    observations: (ApiObservation & { ref: string | null })[];
    defects: (ApiDefect & { ref: string | null })[];
    instructions: (ApiInstruction & { ref: string | null })[];
  };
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
export interface ApiProgressReport {
  id: string;
  projectId: string;
  reference: string;
  authorOrganisationRole: OrganisationRole;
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
}

export interface ReportPayload {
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
  reported: { reportId: string; reference: string; percent: number | null; periodEnd: string; submittedAt: string | null } | null;
  verified: { reportId: string; reference: string; percent: number | null; periodEnd: string; signedOffAt: string | null } | null;
  extension: { grantedDays: number; extendedEndDate: string | null; /** Null for people who may not see requests. */ pending: number | null };
}
