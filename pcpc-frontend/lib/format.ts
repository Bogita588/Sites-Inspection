import type {
  AttendanceStatus,
  DocumentCategory,
  OrganisationType,
  RevisionStatus,
  UserStatus,
  DefectSeverity,
  DefectStatus,
  InstructionPriority,
  InstructionStatus,
  OrganisationRole,
  ProjectPhase,
  ProjectStatus,
  ResponseKind,
  ExtensionStatus,
  RecommendationStance,
  RecordCategory,
  ReportStatus,
  SiteVisitStatus,
  SiteVisitType,
  Visibility,
} from '@/types/api';

export type Tone = 'neutral' | 'brand' | 'info' | 'success' | 'warning' | 'danger';

const dateFormat = new Intl.DateTimeFormat('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFormat = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const timeFormat = new Intl.DateTimeFormat('en-KE', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** `2026-11-09` or a full ISO timestamp -> `9 Nov 2026`. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
}

/** `2026-11-09T14:30:00Z` -> `9 Nov 2026, 14:30`. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : dateTimeFormat.format(date);
}

/** `2026-11-09T14:30:00Z` -> `14:30`. */
export function formatTime(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : timeFormat.format(date);
}

export const PHASE_LABEL: Record<ProjectPhase, string> = {
  scoping: 'Scoping',
  design: 'Design',
  tendering: 'Tendering',
  implementation: 'Implementation',
  completion: 'Completion',
};

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  active: 'Active',
  on_hold: 'On hold',
  completed: 'Completed',
  archived: 'Archived',
};

export const STATUS_TONE: Record<ProjectStatus, Tone> = {
  active: 'success',
  on_hold: 'warning',
  completed: 'info',
  archived: 'neutral',
};

export const ROLE_LABEL: Record<string, string> = {
  project_manager: 'Project Manager',
  consultant: 'Consultant',
  main_consultant_engineer: 'Main Consultant Engineer',
  clerk_of_works: 'Clerk of Works',
  contractor_representative: 'Contractor Rep',
  client_representative: 'Client Rep',
  ict_admin: 'Administrator',
  main_consultant: 'Main Consultant',
};

export const ORG_ROLE_LABEL: Record<OrganisationRole, string> = {
  consultant: 'Consultant',
  contractor: 'Contractor',
  client: 'Client',
};

export const VISIT_TYPE_LABEL: Record<SiteVisitType, string> = {
  routine: 'Routine Inspection',
  scheduled: 'Scheduled Visit',
  random: 'Random / Unannounced',
  emergency: 'Emergency Inspection',
  stage_inspection: 'Stage Inspection',
  cow_requested: 'Clerk of Works Requested',
  contractor_requested: 'Contractor Requested',
  follow_up: 'Follow-up Verification',
  final_inspection: 'Final Practical Completion',
};

export const VISIT_STATUS_LABEL: Record<SiteVisitStatus, string> = {
  requested: 'Requested',
  // The PM "opens" a visit: from then on its SIM page can be written on.
  approved: 'Open',
  rejected: 'Rejected',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const VISIT_STATUS_TONE: Record<SiteVisitStatus, Tone> = {
  requested: 'warning',
  approved: 'info',
  rejected: 'danger',
  completed: 'success',
  cancelled: 'neutral',
};

export const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = {
  invited: 'Invited',
  attended: 'Attended',
  absent: 'Absent',
};

export const ATTENDANCE_TONE: Record<AttendanceStatus, Tone> = {
  invited: 'neutral',
  attended: 'success',
  absent: 'danger',
};

export const VISIBILITY_LABEL: Record<Visibility, string> = {
  internal: 'PLENG Internal Only',
  contractor: 'Contractor & PLENG',
  // An audience, not a level: the server shows 'client' records to the client and PLENG only. The contractor does not see them.
  client: 'Client & PLENG (not the contractor)',
  all_parties: 'All parties (PLENG, contractor and client)',
};

export const VISIBILITY_TONE: Record<Visibility, Tone> = {
  internal: 'brand',
  contractor: 'warning',
  client: 'info',
  all_parties: 'success',
};

// ---------------------------------------------------------------------------
// INSTRUCTION FORMATTERS (Phase F3)
// ---------------------------------------------------------------------------

export const INSTRUCTION_PRIORITY_LABEL: Record<InstructionPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export const INSTRUCTION_PRIORITY_TONE: Record<InstructionPriority, Tone> = {
  low: 'neutral',
  medium: 'info',
  high: 'warning',
  critical: 'danger',
};

export const INSTRUCTION_STATUS_LABEL: Record<InstructionStatus, string> = {
  draft: 'Draft',
  issued: 'Issued',
  acknowledged: 'Acknowledged',
  in_progress: 'In Progress',
  submitted_for_verification: 'Under Verification',
  completed: 'Verified & Completed',
  on_hold: 'On Hold',
  withdrawn: 'Withdrawn',
  reopened: 'Reopened',
};

export const INSTRUCTION_STATUS_TONE: Record<InstructionStatus, Tone> = {
  draft: 'neutral',
  issued: 'brand',
  acknowledged: 'info',
  in_progress: 'warning',
  submitted_for_verification: 'info',
  completed: 'success',
  on_hold: 'neutral',
  withdrawn: 'danger',
  reopened: 'warning',
};

export const RESPONSE_KIND_LABEL: Record<ResponseKind, string> = {
  response: 'Progress Update',
  clarification_request: 'Clarification Request',
  clarification_reply: 'Consultant Reply',
};

/** PLENG Engineering Rule: Overdue is NOT a status; it is computed from the due date. */
export function isInstructionOverdue(dueDate: string | undefined | null, status: InstructionStatus): boolean {
  if (!dueDate) return false;
  if (status === 'completed' || status === 'withdrawn') return false;
  const today = new Date().toISOString().slice(0, 10);
  return dueDate < today;
}

// ---------------------------------------------------------------------------
// DEFECT FORMATTERS (Phase F4)
// ---------------------------------------------------------------------------

export const DEFECT_SEVERITY_LABEL: Record<DefectSeverity, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export const DEFECT_SEVERITY_TONE: Record<DefectSeverity, Tone> = {
  low: 'neutral',
  medium: 'info',
  high: 'warning',
  critical: 'danger',
};

export const DEFECT_STATUS_LABEL: Record<DefectStatus, string> = {
  open: 'Open (Unassigned)',
  assigned: 'Assigned',
  in_progress: 'In Rectification',
  submitted_for_verification: 'Under Verification',
  closed: 'Closed & Verified',
  reopened: 'Reopened',
};

export const DEFECT_STATUS_TONE: Record<DefectStatus, Tone> = {
  open: 'neutral',
  assigned: 'brand',
  in_progress: 'warning',
  submitted_for_verification: 'info',
  closed: 'success',
  reopened: 'danger',
};

/** PLENG Engineering Rule: Overdue is NOT a status; it is computed from the due date. */
export function isDefectOverdue(dueDate: string | undefined | null, status: DefectStatus): boolean {
  if (!dueDate) return false;
  if (status === 'closed') return false;
  const today = new Date().toISOString().slice(0, 10);
  return dueDate < today;
}

export function humanise(key: string): string {
  const text = key.replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function roleLabel(key: string): string {
  return ROLE_LABEL[key] ?? humanise(key);
}

export function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase() || '?';
}

/* ----------------------- administration and documents ----------------------- */

export const ORG_TYPE_LABEL: Record<OrganisationType, string> = {
  pleng: 'PLENG',
  client: 'Client',
  contractor: 'Contractor',
  other: 'Other',
};

export const USER_STATUS_LABEL: Record<UserStatus, string> = { invited: 'Invited', active: 'Active', disabled: 'Disabled' };
export const USER_STATUS_TONE: Record<UserStatus, Tone> = { invited: 'warning', active: 'success', disabled: 'neutral' };

/** Roles a person can hold on a project. (Administrator is a system role, not a project one.) */
export const ASSIGNABLE_ROLES: { key: string; label: string }[] = [
  { key: 'project_manager', label: 'Project Manager' },
  { key: 'consultant', label: 'Consultant' },
  { key: 'main_consultant_engineer', label: 'Main Consultant Engineer' },
  { key: 'clerk_of_works', label: 'Clerk of Works' },
  { key: 'contractor_representative', label: 'Contractor Representative' },
  { key: 'client_representative', label: 'Client Representative' },
];

export const DOCUMENT_CATEGORY_LABEL: Record<DocumentCategory, string> = {
  architectural_drawing: 'Architectural drawing',
  structural_drawing: 'Structural drawing',
  services_drawing: 'Services drawing',
  specification: 'Specification',
  boq: 'Bill of quantities',
  contract: 'Contract',
  tender_document: 'Tender document',
  test_certificate: 'Test certificate',
  laboratory_report: 'Laboratory report',
  contractor_submission: 'Contractor submission',
  cow_report: 'Clerk of Works report',
  meeting_minutes: 'Meeting minutes',
  variation_document: 'Variation document',
  valuation_document: 'Valuation document',
  completion_document: 'Completion document',
  other: 'Other',
};

export const REVISION_STATUS_LABEL: Record<RevisionStatus, string> = {
  for_review: 'For review',
  approved: 'Approved',
  superseded: 'Superseded',
  rejected: 'Rejected',
};
export const REVISION_STATUS_TONE: Record<RevisionStatus, Tone> = {
  for_review: 'warning',
  approved: 'success',
  superseded: 'neutral',
  rejected: 'danger',
};

/* ------------------------------ the SIM ------------------------------ */

export const CATEGORY_LABEL: Record<RecordCategory, string> = {
  general: 'General',
  quality: 'Quality',
  health_safety: 'Health and safety',
  design: 'Design',
  progress: 'Progress',
  other: 'Other',
};

/** What a visit's SIM page is doing, in the words people use: waiting to be opened, open, locked. */
export const SIM_STATE_LABEL: Record<SiteVisitStatus, string> = {
  requested: 'Waiting for the PM',
  approved: 'Open',
  completed: 'Completed',
  rejected: 'Not approved',
  cancelled: 'Cancelled',
};

export const SIM_STATE_TONE: Record<SiteVisitStatus, Tone> = {
  requested: 'warning',
  approved: 'success',
  completed: 'neutral',
  rejected: 'danger',
  cancelled: 'neutral',
};

/** A short audience for a chip: who can see an entry. */
export const VISIBILITY_SHORT: Record<Visibility, string> = {
  internal: 'PLENG only',
  contractor: 'Contractor',
  client: 'Client',
  all_parties: 'All parties',
};

/* ------------------------ field reports and time ------------------------ */

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  draft: 'Draft',
  submitted: 'Waiting for the PM',
  returned: 'Returned',
  signed_off: 'Signed off',
};

export const REPORT_STATUS_TONE: Record<ReportStatus, Tone> = {
  draft: 'neutral',
  submitted: 'warning',
  returned: 'danger',
  signed_off: 'success',
};

export const STANCE_LABEL: Record<RecommendationStance, string> = { agree: 'Agrees', query: 'Queries' };
export const STANCE_TONE: Record<RecommendationStance, Tone> = { agree: 'success', query: 'warning' };

export const EXTENSION_STATUS_LABEL: Record<ExtensionStatus, string> = {
  requested: 'Waiting for the PM',
  granted: 'Granted',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
};

export const EXTENSION_STATUS_TONE: Record<ExtensionStatus, Tone> = {
  requested: 'warning',
  granted: 'success',
  declined: 'danger',
  withdrawn: 'neutral',
};

/** 35 -> "35%", 42.5 -> "42.5%", and a dash for no figure. */
export const formatPercent = (value: number | null | undefined): string => (value === null || value === undefined ? '\u2013' : `${Number.isInteger(value) ? value : value.toFixed(1).replace(/\.0$/, '')}%`);

/** "1 day" or "30 days". */
export const formatDays = (days: number): string => `${days} ${days === 1 ? 'day' : 'days'}`;
