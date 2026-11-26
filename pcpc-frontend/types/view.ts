/**
 * View models: the shapes the inspection screens (site visits, observations, instructions, defects)
 * are written against. They carry resolved names and references ("Eng. Kariuki", "SV-0014").
 *
 * The API does NOT send these shapes. It sends IDs (see types/api.ts, the Api* types), and
 * lib/adapters.ts turns one into the other. Keep the two apart: a screen type that quietly
 * differs from the API is how a screen crashes on real data.
 */

import type {
  AttendanceStatus,
  ImageLinks,
  InstructionStatus,
  InstructionType,
  OrganisationRole,
  ResponseKind,
  SiteReportKind,
  SiteVisitStatus,
  SiteVisitType,
  Visibility,
} from '@/types/api';

export type {
  AttendanceStatus, InstructionStatus,
  ResponseKind, SiteVisitStatus, SiteVisitType, Visibility,
};

// SITE VISITS & OPERATIONS (Phase F2)
// ---------------------------------------------------------------------------




export interface SiteVisitAttendee {
  userId: string;
  fullName: string;
  role: string;
  organisationRole: OrganisationRole;
  organisationName: string;
  attendance: AttendanceStatus;
}

export interface SiteVisit {
  id: string;
  projectId: string;
  reference: string;
  visitType: SiteVisitType;
  status: SiteVisitStatus;
  purpose: string;
  locationText?: string;
  constructionStage?: string;
  scheduledAt?: string;
  requestedBy: {
    userId: string;
    fullName: string;
    role: string;
  };
  decidedBy?: {
    userId: string;
    fullName: string;
  };
  decidedAt?: string;
  decisionReason?: string;
  /** Why an emergency visit cannot wait. Present only for emergency visits. */
  emergencyReason?: string;
  /** The optional checklist at the top of the page: site report, site instructions, site incident. */
  reportKinds: SiteReportKind[];
  completedAt?: string;
  attendees: SiteVisitAttendee[];
  createdAt: string;
  version: number;
}

// ---------------------------------------------------------------------------
// OBSERVATIONS (Phase F2)
// ---------------------------------------------------------------------------


export interface Discipline {
  id: string;
  key: string;
  name: string;
  code: string;
}

export interface ObservationAttachment extends ImageLinks {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  url: string;
  caption?: string;
  uploadedAt: string;
}

export interface Suggestion {
  id: string;
  projectId: string;
  reference: string;
  siteVisitId?: string;
  siteVisitReference?: string;
  description: string;
  locationText?: string;
  status: 'submitted' | 'accepted' | 'noted' | 'declined';
  decisionReason?: string;
  decidedBy?: { userId: string; fullName: string; role: string };
  decidedAt?: string;
  /** The consultant directed to write the instruction, when the project manager named one. */
  writer?: { userId: string; fullName: string; role: string };
  /** When PLENG wrote it for the client: whose it is. */
  onBehalfOfName?: string;
  recordedBy: { userId: string; fullName: string; role: string };
  recordedAt: string;
  version: number;
}

export interface Observation {
  id: string;
  projectId: string;
  reference: string;
  siteVisitId?: string;
  siteVisitReference?: string;
  disciplineId?: string;
  disciplineKey?: string;
  disciplineName?: string;
  locationText?: string;
  constructionStage?: string;
  description: string;
  visibility: Visibility;
  /** Where the note came from (the author's discipline, or their role). */
  sourceKey?: string;
  recordedBy: {
    userId: string;
    fullName: string;
    role: string;
  };
  recordedAt: string;
  attachments?: ObservationAttachment[];
  version: number;
}

// ---------------------------------------------------------------------------
// SITE INSTRUCTIONS (Phase F3)
// ---------------------------------------------------------------------------




export interface InstructionResponse {
  id: string;
  instructionId: string;
  projectId: string;
  kind: ResponseKind;
  body: string;
  author: {
    userId: string;
    fullName: string;
    role: string;
    organisationRole: OrganisationRole;
  };
  createdAt: string;
  /** Set when PLENG wrote it down for the contractor. */
  recorded?: { byName: string; method: string; happenedAt: string };
}

export interface SiteInstruction {
  /** Waits on the viewer. */
  awaitingYou?: boolean;
  /** The contractor's last question or decline that nobody has answered: the ball is with the writer. */
  openAsk?: { kind: 'clarification_request' | 'decline'; body: string } | null;
  id: string;
  projectId: string;
  reference: string; // e.g. INS-0004
  title: string;
  body: string;
  status: InstructionStatus;
  dueDate?: string; // YYYY-MM-DD
  siteVisitId?: string;
  siteVisitReference?: string;
  observationId?: string;
  observationReference?: string;
  suggestionId?: string;
  suggestionReference?: string;
  disciplineId?: string;
  disciplineName?: string;
  assignedOrganisation?: {
    id: string;
    name: string;
  };
  visibility: Visibility;
  instructionType?: InstructionType | null;
  /** The earlier instruction this one follows up, if any. */
  followsInstructionId?: string | null;
  /** How many times it was edited before the contractor acknowledged it. */
  amendmentCount?: number;
  createdBy: {
    userId: string;
    fullName: string;
    role: string;
  };
  issuedBy?: {
    userId: string;
    fullName: string;
    role: string;
  };
  issuedAt?: string;
  responses?: InstructionResponse[];
  /** Status changes with their comments, from the audit history. */
  history?: AuditEntry[];
  createdAt: string;
  version: number;
}

// ---------------------------------------------------------------------------
// DEFECTS (Phase F4)
// ---------------------------------------------------------------------------



export interface AuditEntry {
  id: string;
  action: string;
  actorUserId: string;
  actorName?: string;
  previousStatus?: string;
  newStatus?: string;
  comment?: string;
  /** How it was done, when not by signing in: 'email_link'. */
  via?: string;
  /** Set when PLENG wrote it down for the contractor. */
  recorded?: { byName: string; method: string; happenedAt: string };
  createdAt: string;
}



