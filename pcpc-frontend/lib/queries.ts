'use client';

/**
 * lib/queries.ts
 *
 * Every request the app makes, as TanStack Query hooks. Hooks return RAW API records (the Api*
 * types). Names and references are added by lib/adapters.ts, in lib/inspection-data.ts.
 *
 * Writes refresh the lists they affect. A failed write throws, and the page that called it shows
 * a message: nothing here pretends a save worked.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, api } from '@/lib/api';
import { prepareImage } from '@/lib/image';
import type {
  ApiAttachment,
  ApiDefect,
  ApiDiscipline,
  ApiHistoryEntry,
  ApiInstruction,
  ApiInstructionResponse,
  ApiObservation,
  ApiSiteVisit,
  AttachmentEntityType,
  DefectSeverity,
  DefectStatus,
  InstructionPriority,
  InstructionStatus,
  Project,
  ProjectDetail,
  ProjectMember,
  ResponseKind,
  SiteVisitType,
  UploadTicket,
  Visibility,
} from '@/types/api';

/** The API returns at most 200 per list. Screens filter and search on the device. */
const LIST = { limit: 200 } as const;

const base = (projectId: string | undefined) => ['projects', projectId] as const;

/* ------------------------------ project -------------------------------- */

export function useProjects() {
  return useQuery({ queryKey: ['projects'], queryFn: () => api<Project[]>('/projects') });
}

export function useProject(projectId: string | undefined) {
  return useQuery({
    queryKey: base(projectId),
    queryFn: () => api<ProjectDetail>(`/projects/${projectId}`),
    enabled: Boolean(projectId),
  });
}

export function useMembers(projectId: string | undefined) {
  return useQuery({
    queryKey: [...base(projectId), 'members'],
    queryFn: () => api<ProjectMember[]>(`/projects/${projectId}/members`),
    enabled: Boolean(projectId),
  });
}

export function useDisciplines() {
  return useQuery({
    queryKey: ['disciplines'],
    queryFn: () => api<ApiDiscipline[]>('/disciplines'),
    staleTime: 60 * 60_000,
  });
}

/* ------------------------------- lists --------------------------------- */

type Gate = { enabled?: boolean };

export function useApiSiteVisits(projectId: string | undefined, { enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: [...base(projectId), 'site-visits'],
    queryFn: () => api<ApiSiteVisit[]>(`/projects/${projectId}/site-visits`, { query: LIST }),
    enabled: Boolean(projectId) && enabled,
  });
}

export function useApiObservations(projectId: string | undefined, { enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: [...base(projectId), 'observations'],
    queryFn: () => api<ApiObservation[]>(`/projects/${projectId}/observations`, { query: LIST }),
    enabled: Boolean(projectId) && enabled,
  });
}

export function useApiInstructions(projectId: string | undefined, { enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: [...base(projectId), 'instructions'],
    queryFn: () => api<ApiInstruction[]>(`/projects/${projectId}/instructions`, { query: LIST }),
    enabled: Boolean(projectId) && enabled,
  });
}

export function useApiDefects(projectId: string | undefined, { enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: [...base(projectId), 'defects'],
    queryFn: () => api<ApiDefect[]>(`/projects/${projectId}/defects`, { query: LIST }),
    enabled: Boolean(projectId) && enabled,
  });
}

/* ------------------------- single records ------------------------------ */

/** The single-defect response also carries its linked instructions. */
export function useApiDefect(projectId: string | undefined, defectId: string | null) {
  return useQuery({
    queryKey: [...base(projectId), 'defect', defectId],
    queryFn: () => api<ApiDefect>(`/projects/${projectId}/defects/${defectId}`),
    enabled: Boolean(projectId && defectId),
  });
}

export function useDefectHistory(projectId: string | undefined, defectId: string | null) {
  return useQuery({
    queryKey: [...base(projectId), 'defect', defectId, 'history'],
    queryFn: () => api<ApiHistoryEntry[]>(`/projects/${projectId}/defects/${defectId}/history`),
    enabled: Boolean(projectId && defectId),
  });
}

export function useInstructionResponses(projectId: string | undefined, instructionId: string | null) {
  return useQuery({
    queryKey: [...base(projectId), 'instruction', instructionId, 'responses'],
    queryFn: () => api<ApiInstructionResponse[]>(`/projects/${projectId}/instructions/${instructionId}/responses`),
    enabled: Boolean(projectId && instructionId),
  });
}

export function useInstructionHistory(projectId: string | undefined, instructionId: string | null) {
  return useQuery({
    queryKey: [...base(projectId), 'instruction', instructionId, 'history'],
    queryFn: () => api<ApiHistoryEntry[]>(`/projects/${projectId}/instructions/${instructionId}/history`),
    enabled: Boolean(projectId && instructionId),
  });
}

export function useAttachments(projectId: string | undefined, entityType: AttachmentEntityType, entityId: string | null) {
  return useQuery({
    queryKey: [...base(projectId), 'attachments', entityType, entityId],
    queryFn: () => api<ApiAttachment[]>(`/projects/${projectId}/attachments`, { query: { entityType, entityId: entityId ?? undefined } }),
    enabled: Boolean(projectId && entityId),
  });
}

/* ------------------------------ writes --------------------------------- */

function useRefresh(projectId: string) {
  const client = useQueryClient();
  return (...parts: string[]) => client.invalidateQueries({ queryKey: [...base(projectId), ...parts] });
}

export function useRequestVisit(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (body: { visitType: SiteVisitType; purpose: string; locationText?: string; constructionStage?: string; scheduledAt?: string }) =>
      api<ApiSiteVisit>(`/projects/${projectId}/site-visits`, { method: 'POST', body }),
    onSuccess: () => refresh('site-visits'),
  });
}

export function useDecideVisit(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ visitId, ...body }: { visitId: string; decision: 'approve' | 'reject'; reason?: string; scheduledAt?: string; attendeeUserIds?: string[] }) =>
      api<ApiSiteVisit>(`/projects/${projectId}/site-visits/${visitId}/decision`, { method: 'POST', body }),
    onSuccess: () => refresh('site-visits'),
  });
}

export function useCompleteVisit(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ visitId, attendedUserIds }: { visitId: string; attendedUserIds: string[] }) =>
      api<ApiSiteVisit>(`/projects/${projectId}/site-visits/${visitId}/complete`, { method: 'POST', body: { attendedUserIds } }),
    onSuccess: () => refresh('site-visits'),
  });
}

export function useCancelVisit(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ visitId, reason }: { visitId: string; reason?: string }) =>
      api<ApiSiteVisit>(`/projects/${projectId}/site-visits/${visitId}/cancel`, { method: 'POST', body: { reason } }),
    onSuccess: () => refresh('site-visits'),
  });
}

export function useCreateObservation(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (body: { description: string; locationText?: string; disciplineKey?: string; visibility: Visibility; siteVisitId?: string }) =>
      api<ApiObservation>(`/projects/${projectId}/observations`, { method: 'POST', body }),
    onSuccess: () => refresh('observations'),
  });
}

export function useCreateInstruction(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (body: {
      title: string; body: string; priority: InstructionPriority; dueDate?: string; disciplineKey?: string;
      siteVisitId?: string; observationId?: string; assignedProjectOrganisationId?: string; visibility?: Visibility;
    }) => api<ApiInstruction>(`/projects/${projectId}/instructions`, { method: 'POST', body }),
    onSuccess: () => refresh('instructions'),
  });
}

export function useTransitionInstruction(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ instructionId, to, comment }: { instructionId: string; to: InstructionStatus; comment?: string }) =>
      api<ApiInstruction>(`/projects/${projectId}/instructions/${instructionId}/transitions`, { method: 'POST', body: { to, comment } }),
    onSuccess: (_data, vars) => Promise.all([refresh('instructions'), refresh('instruction', vars.instructionId)]),
  });
}

export function useAddResponse(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ instructionId, kind, body }: { instructionId: string; kind: ResponseKind; body: string }) =>
      api<ApiInstructionResponse>(`/projects/${projectId}/instructions/${instructionId}/responses`, { method: 'POST', body: { kind, body } }),
    onSuccess: (_data, vars) => refresh('instruction', vars.instructionId),
  });
}

export function useCreateDefect(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (body: {
      title: string; description: string; locationText?: string; severity: DefectSeverity; dueDate?: string;
      siteVisitId?: string; observationId?: string; disciplineKey?: string; visibility?: Visibility;
    }) => api<ApiDefect>(`/projects/${projectId}/defects`, { method: 'POST', body }),
    onSuccess: () => refresh('defects'),
  });
}

export function useTransitionDefect(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ defectId, to, ...rest }: { defectId: string; to: DefectStatus; comment?: string; assignedProjectOrganisationId?: string; assignedToUserId?: string; dueDate?: string }) =>
      api<ApiDefect>(`/projects/${projectId}/defects/${defectId}/transitions`, { method: 'POST', body: { to, ...rest } }),
    onSuccess: (_data, vars) => Promise.all([refresh('defects'), refresh('defect', vars.defectId)]),
  });
}

export function useLinkDefectInstruction(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ defectId, instructionId }: { defectId: string; instructionId: string }) =>
      api<{ defectId: string; instructionId: string }>(`/projects/${projectId}/defects/${defectId}/instruction-links`, { method: 'POST', body: { instructionId } }),
    onSuccess: (_data, vars) => refresh('defect', vars.defectId),
  });
}

/* ----------------------------- evidence -------------------------------- */

/**
 * Photo upload, in the three steps the backend defines:
 *   1. register the file (the server answers with a short-lived upload link),
 *   2. send the bytes straight to storage,
 *   3. confirm, so the server checks the file arrived intact.
 * Any failure throws; nothing is half-saved from the user's point of view.
 */
export async function uploadEvidence(projectId: string, entityType: AttachmentEntityType, entityId: string, original: File): Promise<ApiAttachment> {
  const file = await prepareImage(original);
  const registered = await api<{ attachment: ApiAttachment; upload: UploadTicket | null }>(`/projects/${projectId}/attachments`, {
    method: 'POST',
    // The client id makes a retry after a dropped connection safe: it returns the same record.
    body: { entityType, entityId, filename: file.name, mimeType: file.type, sizeBytes: file.size, clientId: crypto.randomUUID() },
  });

  if (registered.upload) {
    let response: Response;
    try {
      response = await fetch(registered.upload.url, { method: registered.upload.method, headers: registered.upload.headers, body: file, credentials: 'omit' });
    } catch {
      throw new ApiError({ status: 0, code: 'UPLOAD_FAILED', message: 'The photo could not be sent. Check your connection and try again.' });
    }
    if (!response.ok) throw new ApiError({ status: response.status, code: 'UPLOAD_FAILED', message: 'The photo could not be stored. Please try again.' });
  }
  return api<ApiAttachment>(`/projects/${projectId}/attachments/${registered.attachment.id}/confirm`, { method: 'POST' });
}

export function useUploadEvidence(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ entityType, entityId, file }: { entityType: AttachmentEntityType; entityId: string; file: File }) =>
      uploadEvidence(projectId, entityType, entityId, file),
    onSuccess: (_data, vars) => refresh('attachments', vars.entityType, vars.entityId),
  });
}
