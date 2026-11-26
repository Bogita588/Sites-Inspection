import type {
  AttendanceStatus,
  DocumentCategory,
  OrganisationType,
  RevisionStatus,
  UserStatus,
  InstructionStatus,
  OrganisationRole,
  ProjectPhase,
  ProjectStatus,
  ResponseKind,
  ExtensionStatus,
  RecommendationStance,
  ReportKind,
  ReportRequestRole,
  ReportRequestStatus,
  ReportStatus,
  SiteVisitStatus,
  SiteVisitType,
  KnownSiteVisitType,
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

export const PHASE_LABEL: Record<ProjectPhase, string> = {
  design_stage: 'Design Stage',
  dr_submitted: 'DR Submitted',
  tendering: 'Tendering',
  pending_ter: 'Pending TER',
  re_tendering: 'Re-Tendering',
  pending_ter_approval: 'Pending TER Approval',
  in_progress: 'In Progress',
  completed: 'Completed',
  closed: 'Closed',
  on_hold: 'On Hold',
};

const kesFormat = new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 2, minimumFractionDigits: 0 });
/** `"1500000.50"` -> `KES 1,500,000.50`. Money stays text until it is shown, so it never loses a cent. */
export function formatKes(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const amount = Number(value);
  return Number.isFinite(amount) ? kesFormat.format(amount).replace(/\u00a0/g, ' ') : '';
}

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
  beneficiary_representative: 'Beneficiary Rep',
  ict_admin: 'Administrator',
  main_consultant: 'Project Lead',
};

export const ORG_ROLE_LABEL: Record<OrganisationRole, string> = {
  consultant: 'Consultant',
  contractor: 'Contractor',
  client: 'Client',
  beneficiary: 'Beneficiary',
};

export const VISIT_TYPE_LABEL: Record<KnownSiteVisitType, string> = {
  routine: 'Routine inspection',
  random: 'Random / unannounced',
  stage_inspection: 'Stage inspection',
  emergency: 'Emergency inspection',
  follow_up: 'Follow-up inspection',
  final_inspection: 'Final inspection',
  client_visit: 'Client visit (suggestions)',
  // Older kinds, kept so old inspections still read properly. They are no longer offered.
  scheduled: 'Scheduled visit',
  cow_requested: 'Clerk of works visit',
  contractor_requested: 'Contractor visit',
};

/** The words for a kind of inspection; a kind of the person's own ("Other") is shown as they wrote it. */
export const visitTypeLabel = (type: SiteVisitType): string => (type in VISIT_TYPE_LABEL ? VISIT_TYPE_LABEL[type as KnownSiteVisitType] : type);

/** The kinds of inspection a person may choose now, in the order they are offered. */
export const OFFERED_VISIT_TYPES: KnownSiteVisitType[] = ['routine', 'random', 'stage_inspection', 'emergency', 'follow_up', 'final_inspection', 'client_visit'];

/** An inspection's SIM page is open or closed. The older request-and-approval values read as one or the other. */
export const isOpenVisit = (status: SiteVisitStatus): boolean => status === 'open' || status === 'requested' || status === 'approved';

/** A planned inspection that has not started yet. Nothing can be written on it until it is started on site. */
export const isScheduledVisit = (status: SiteVisitStatus): boolean => status === 'scheduled';

/** Planned, and its date has passed without it being started. */
export const isOverdueVisit = (status: SiteVisitStatus, scheduledAt: string | null | undefined, now: number = Date.now()): boolean =>
  status === 'scheduled' && Boolean(scheduledAt) && new Date(scheduledAt as string).getTime() < now;

export const VISIT_STATUS_LABEL: Record<SiteVisitStatus, string> = {
  scheduled: 'Scheduled',
  open: 'Open',
  closed: 'Closed',
  requested: 'Open',
  approved: 'Open',
  rejected: 'Closed',
  completed: 'Closed',
  cancelled: 'Cancelled',
};

export const VISIT_STATUS_TONE: Record<SiteVisitStatus, Tone> = {
  scheduled: 'info',
  open: 'success',
  closed: 'neutral',
  requested: 'success',
  approved: 'success',
  rejected: 'neutral',
  completed: 'neutral',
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

export const INSTRUCTION_STATUS_LABEL: Record<InstructionStatus, string> = {
  draft: 'Draft',
  issued: 'Issued',
  acknowledged: 'Acknowledged',
  in_progress: 'In Progress',
  submitted_for_verification: 'Submitted: awaiting the clerk of works',
  site_verified: 'Verified on site: awaiting the PM',
  completed: 'Verified & Completed',
  paused: 'Paused',
  on_hold: 'Paused',
  withdrawn: 'Withdrawn',
  reopened: 'Reopened',
};

export const SUGGESTION_STATUS_LABEL = { submitted: 'Waiting for a decision', accepted: 'Approved', noted: 'Noted', declined: 'Closed, no instruction' } as const;
export const SUGGESTION_STATUS_TONE: Record<keyof typeof SUGGESTION_STATUS_LABEL, Tone> = { submitted: 'info', accepted: 'success', noted: 'neutral', declined: 'danger' };

export const INSTRUCTION_STATUS_TONE: Record<InstructionStatus, Tone> = {
  draft: 'neutral',
  issued: 'brand',
  acknowledged: 'info',
  in_progress: 'warning',
  submitted_for_verification: 'info',
  site_verified: 'brand',
  completed: 'success',
  paused: 'neutral',
  on_hold: 'neutral',
  withdrawn: 'danger',
  reopened: 'warning',
};

export const RESPONSE_KIND_LABEL: Record<ResponseKind, string> = {
  response: 'Progress Update',
  clarification_request: 'Clarification Request',
  clarification_reply: 'Consultant Reply',
  decline: 'Declined',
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
  { key: 'clerk_of_works', label: 'Clerk of Works' },
  { key: 'contractor_representative', label: 'Contractor Representative' },
  { key: 'client_representative', label: 'Client Representative' },
  { key: 'beneficiary_representative', label: 'Beneficiary Representative' },
];

export const DOCUMENT_CATEGORY_LABEL: Record<DocumentCategory, string> = {
  architectural_drawing: 'Architectural drawing',
  structural_drawing: 'Structural drawing',
  services_drawing: 'Services drawing',
  specification: 'Specification',
  contract: 'Contract',
  tender_document: 'Tender document',
  test_certificate: 'Test certificate',
  laboratory_report: 'Laboratory report',
  contractor_submission: 'Contractor submission',
  cow_report: 'Clerk of Works report',
  meeting_minutes: 'Meeting minutes',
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

/** What an inspection's SIM page is doing, in the words people use: open for writing, or closed and locked. */
export const SIM_STATE_LABEL = VISIT_STATUS_LABEL;
export const SIM_STATE_TONE = VISIT_STATUS_TONE;

const SOURCE_LABEL: Record<string, string> = {
  project_manager: 'Project manager',
  consultant: 'Consultant',
  clerk_of_works: 'Clerk of works',
  contractor_representative: 'Contractor',
  client_representative: 'Client',
  beneficiary_representative: 'Beneficiary',
  main_consultant: 'Project lead',
  main_consultant_engineer: 'Main consultant',
};

/**
 * Where a note came from, for a label: the author's discipline when they have one (its name from the administrator's list), otherwise
 * their role. The system sets the key, so the label cannot be wrong.
 */
export function sourceLabel(sourceKey: string | null | undefined, disciplineName?: string | undefined): string | null {
  if (!sourceKey) return null;
  return disciplineName ?? SOURCE_LABEL[sourceKey] ?? sourceKey.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());
}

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

export const REPORT_KIND_LABEL: Record<ReportKind, string> = { weekly: 'Weekly report', biweekly: 'Biweekly report', monthly: 'Monthly report', special: 'Special report' };
export const REQUEST_STATUS_LABEL: Record<ReportRequestStatus, string> = { open: 'Requested', submitted: 'Sent', skipped: 'No report this period', cancelled: 'Cancelled' };
export const REQUEST_STATUS_TONE: Record<ReportRequestStatus, Tone> = { open: 'info', submitted: 'success', skipped: 'neutral', cancelled: 'neutral' };
export const REQUEST_ROLE_LABEL: Record<ReportRequestRole, string> = { contractor_representative: 'Contractor', clerk_of_works: 'Clerk of works' };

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

/** A length of time worked out in hours, said the way people say it: under an hour, in hours, then in days. A dash when there is none. */
export function formatHours(hours: number | null | undefined): string {
  if (hours === null || hours === undefined) return '\u2013';
  if (hours < 1) return 'under 1 h';
  if (hours < 48) return `${Math.round(hours)} h`;
  return `${Math.round(hours / 24)} days`;
}
