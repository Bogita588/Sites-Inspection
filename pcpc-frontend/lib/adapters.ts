/**
 * lib/adapters.ts
 *
 * API records (IDs) -> the view models the screens are written for (names and references).
 * Pure functions: give them records and lookups, get view models back. No network, no React.
 */

import type { Directory, Person } from '@/lib/directory';
import type {
  ApiAttachment,
  ApiDefect,
  ApiDiscipline,
  ApiHistoryEntry,
  ApiInstruction,
  ApiInstructionResponse,
  ApiObservation,
  ApiSiteVisit,
  DefectStatus,
} from '@/types/api';
import type {
  Defect,
  DefectAttachment,
  DefectAuditEntry,
  Discipline,
  InstructionResponse,
  Observation,
  ObservationAttachment,
  SiteInstruction,
  SiteVisit,
} from '@/types/view';

const SHORT_CODE: Record<string, string> = {
  architecture: 'ARC',
  civil_structural: 'C/S',
  services_engineering: 'MEP',
  quantity_surveying: 'QS',
  project_management: 'PM',
  main_consultant_engineering: 'MCE',
  ict: 'ICT',
};

export function toDiscipline(api: ApiDiscipline): Discipline {
  return { id: api.id, key: api.key, name: api.name, code: SHORT_CODE[api.key] ?? api.key.slice(0, 3).toUpperCase() };
}

/** Everything an adapter may need to resolve. Build once per page. */
export interface Lookups {
  directory: Directory;
  disciplines: Map<string, Discipline>;
  /** record id -> reference, for "SV-0014" style cross-links */
  visitReference: Map<string, string>;
  observationReference: Map<string, string>;
}

export function buildLookups(input: {
  directory: Directory;
  disciplines: Discipline[];
  visits?: Pick<ApiSiteVisit, 'id' | 'reference'>[];
  observations?: Pick<ApiObservation, 'id' | 'reference'>[];
}): Lookups {
  return {
    directory: input.directory,
    disciplines: new Map(input.disciplines.map((discipline) => [discipline.id, discipline])),
    visitReference: new Map((input.visits ?? []).map((visit) => [visit.id, visit.reference])),
    observationReference: new Map((input.observations ?? []).map((observation) => [observation.id, observation.reference])),
  };
}

const nameAndRole = (person: Person) => ({ userId: person.userId, fullName: person.fullName, role: person.role });
const opt = <T>(value: T | null | undefined): T | undefined => value ?? undefined;

export function toSiteVisit(api: ApiSiteVisit, lookups: Lookups): SiteVisit {
  const { directory } = lookups;
  const decider = api.decidedBy ? directory.person(api.decidedBy) : null;
  return {
    id: api.id,
    projectId: api.projectId,
    reference: api.reference,
    visitType: api.visitType,
    status: api.status,
    purpose: api.purpose,
    locationText: opt(api.locationText),
    constructionStage: opt(api.constructionStage),
    scheduledAt: opt(api.scheduledAt),
    requestedBy: nameAndRole(directory.person(api.requestedBy)),
    decidedBy: decider ? { userId: decider.userId, fullName: decider.fullName } : undefined,
    decidedAt: opt(api.decidedAt),
    decisionReason: opt(api.decisionReason),
    emergencyReason: opt(api.emergencyReason),
    completedAt: opt(api.completedAt),
    // Older or partial responses may lack the list. A screen must never crash on that.
    attendees: (api.attendees ?? []).map((attendee) => {
      const person = directory.person(attendee.userId);
      return {
        userId: attendee.userId,
        fullName: person.fullName,
        role: person.role,
        organisationRole: person.organisationRole,
        organisationName: person.organisationName,
        attendance: attendee.attendance,
      };
    }),
    createdAt: api.createdAt,
    version: api.version,
  };
}

export function toObservation(api: ApiObservation, lookups: Lookups, attachments?: ObservationAttachment[]): Observation {
  const discipline = api.disciplineId ? lookups.disciplines.get(api.disciplineId) : undefined;
  return {
    id: api.id,
    projectId: api.projectId,
    reference: api.reference,
    siteVisitId: opt(api.siteVisitId),
    siteVisitReference: api.siteVisitId ? lookups.visitReference.get(api.siteVisitId) : undefined,
    disciplineId: opt(api.disciplineId),
    disciplineKey: discipline?.key,
    disciplineName: discipline?.name,
    locationText: opt(api.locationText),
    description: api.description,
    visibility: api.visibility,
    category: api.category,
    affectsBoq: api.affectsBoq,
    recordedBy: nameAndRole(lookups.directory.person(api.recordedBy)),
    recordedAt: api.createdAt,
    attachments,
    version: api.version,
  };
}

export function toInstructionResponse(api: ApiInstructionResponse, lookups: Lookups): InstructionResponse {
  const person = lookups.directory.person(api.authorUserId);
  return {
    id: api.id,
    instructionId: api.instructionId,
    projectId: api.projectId,
    kind: api.kind,
    body: api.body,
    author: { ...nameAndRole(person), organisationRole: person.organisationRole },
    createdAt: api.createdAt,
  };
}

export function toInstruction(api: ApiInstruction, lookups: Lookups, responses?: InstructionResponse[]): SiteInstruction {
  const { directory } = lookups;
  const discipline = api.disciplineId ? lookups.disciplines.get(api.disciplineId) : undefined;
  const orgName = directory.organisationName(api.assignedProjectOrganisationId);
  return {
    id: api.id,
    projectId: api.projectId,
    reference: api.reference,
    title: api.title,
    body: api.body,
    priority: api.priority,
    status: api.status,
    dueDate: opt(api.dueDate),
    siteVisitId: opt(api.siteVisitId),
    siteVisitReference: api.siteVisitId ? lookups.visitReference.get(api.siteVisitId) : undefined,
    observationId: opt(api.observationId),
    observationReference: api.observationId ? lookups.observationReference.get(api.observationId) : undefined,
    disciplineId: opt(api.disciplineId),
    disciplineName: discipline?.name,
    assignedOrganisation: api.assignedProjectOrganisationId ? { id: api.assignedProjectOrganisationId, name: orgName ?? 'Organisation' } : undefined,
    visibility: api.visibility,
    category: api.category,
    affectsBoq: api.affectsBoq,
    createdBy: nameAndRole(directory.person(api.createdBy)),
    issuedBy: api.issuedBy ? nameAndRole(directory.person(api.issuedBy)) : undefined,
    issuedAt: opt(api.issuedAt),
    responses,
    createdAt: api.createdAt,
    version: api.version,
  };
}

export function toAuditEntry(api: ApiHistoryEntry, index: number, lookups: Lookups): DefectAuditEntry {
  return {
    id: `${api.at}-${index}`,
    action: api.action,
    actorUserId: api.actorUserId ?? '',
    actorName: api.actorUserId ? lookups.directory.person(api.actorUserId).fullName : undefined,
    previousStatus: (api.from ?? undefined) as DefectStatus | undefined,
    newStatus: (api.to ?? undefined) as DefectStatus | undefined,
    comment: opt(api.comment),
    createdAt: api.at,
  };
}

export interface DefectExtras {
  attachments?: DefectAttachment[];
  history?: DefectAuditEntry[];
}

export function toDefect(api: ApiDefect, lookups: Lookups, extras: DefectExtras = {}): Defect {
  const { directory } = lookups;
  const discipline = api.disciplineId ? lookups.disciplines.get(api.disciplineId) : undefined;
  const assignee = api.assignedToUserId ? directory.person(api.assignedToUserId) : null;
  return {
    id: api.id,
    projectId: api.projectId,
    reference: api.reference,
    title: api.title,
    description: api.description,
    locationText: opt(api.locationText),
    severity: api.severity,
    status: api.status,
    dueDate: opt(api.dueDate),
    siteVisitId: opt(api.siteVisitId),
    siteVisitReference: api.siteVisitId ? lookups.visitReference.get(api.siteVisitId) : undefined,
    observationId: opt(api.observationId),
    observationReference: api.observationId ? lookups.observationReference.get(api.observationId) : undefined,
    disciplineId: opt(api.disciplineId),
    disciplineKey: discipline?.key,
    disciplineName: discipline?.name,
    assignedProjectOrganisationId: opt(api.assignedProjectOrganisationId),
    assignedOrganisationName: directory.organisationName(api.assignedProjectOrganisationId),
    assignedToUserId: opt(api.assignedToUserId),
    assignedToUserName: assignee?.fullName,
    identifiedBy: { userId: api.identifiedBy, fullName: directory.person(api.identifiedBy).fullName, role: directory.person(api.identifiedBy).role },
    visibility: api.visibility,
    category: api.category,
    affectsBoq: api.affectsBoq,
    attachments: extras.attachments,
    linkedInstructions: api.linkedInstructions,
    history: extras.history,
    isOverdue: api.isOverdue,
    createdAt: api.createdAt,
    version: api.version,
  };
}

/** An uploaded file as the gallery shows it. The picture itself is fetched on demand (see AttachmentImage). */
export function toDefectAttachment(api: ApiAttachment): DefectAttachment {
  return { id: api.id, url: '', caption: api.originalFilename, createdAt: api.createdAt };
}

export function toObservationAttachment(api: ApiAttachment): ObservationAttachment {
  return {
    id: api.id,
    fileName: api.originalFilename,
    fileSize: api.sizeBytes,
    mimeType: api.mimeType,
    url: '',
    uploadedAt: api.createdAt,
  };
}
