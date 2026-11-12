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
  DefectSeverity,
  DefectStatus,
  InstructionPriority,
  InstructionStatus,
  OrganisationRole,
  ResponseKind,
  SiteVisitStatus,
  SiteVisitType,
  RecordCategory,
  Visibility,
} from '@/types/api';

export type {
  AttendanceStatus, DefectSeverity, DefectStatus, InstructionPriority, InstructionStatus,
  RecordCategory, ResponseKind, SiteVisitStatus, SiteVisitType, Visibility,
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

export interface ObservationAttachment {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  url: string;
  caption?: string;
  uploadedAt: string;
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
  category?: RecordCategory;
  affectsBoq?: boolean;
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
}

export interface SiteInstruction {
  id: string;
  projectId: string;
  reference: string; // e.g. INS-0004
  title: string;
  body: string;
  priority: InstructionPriority;
  status: InstructionStatus;
  dueDate?: string; // YYYY-MM-DD
  siteVisitId?: string;
  siteVisitReference?: string;
  observationId?: string;
  observationReference?: string;
  disciplineId?: string;
  disciplineName?: string;
  assignedOrganisation?: {
    id: string;
    name: string;
  };
  visibility: Visibility;
  category?: RecordCategory;
  affectsBoq?: boolean;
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
  history?: DefectAuditEntry[];
  createdAt: string;
  version: number;
}

// ---------------------------------------------------------------------------
// DEFECTS (Phase F4)
// ---------------------------------------------------------------------------



export interface DefectAuditEntry {
  id: string;
  action: string;
  actorUserId: string;
  actorName?: string;
  previousStatus?: DefectStatus;
  newStatus?: DefectStatus;
  comment?: string;
  createdAt: string;
}

export interface DefectLinkedInstruction {
  id: string;
  reference: string;
  title: string;
  status: InstructionStatus;
}

export interface DefectAttachment {
  id: string;
  url: string;
  caption?: string;
  stage?: 'identification' | 'rectification' | 'verification';
  createdAt: string;
}

export interface Defect {
  id: string;
  projectId: string;
  reference: string; // e.g. DEF-0001
  title: string;
  description: string;
  locationText?: string;
  severity: DefectSeverity;
  status: DefectStatus;
  dueDate?: string; // YYYY-MM-DD
  siteVisitId?: string;
  siteVisitReference?: string;
  observationId?: string;
  observationReference?: string;
  disciplineId?: string;
  disciplineKey?: string;
  disciplineName?: string;
  assignedProjectOrganisationId?: string;
  assignedOrganisationName?: string;
  assignedToUserId?: string;
  assignedToUserName?: string;
  identifiedBy: {
    userId: string;
    fullName: string;
    role?: string;
  };
  visibility: Visibility;
  category?: RecordCategory;
  affectsBoq?: boolean;
  attachments?: DefectAttachment[];
  linkedInstructions?: DefectLinkedInstruction[];
  history?: DefectAuditEntry[];
  isOverdue?: boolean;
  createdAt: string;
  closedAt?: string;
  version: number;
}
