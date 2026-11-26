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

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, api, apiEnvelope } from '@/lib/api';
import { prepareImage } from '@/lib/image';
import { getCaption } from '@/lib/photo-caption';
import { SESSION_KEY } from '@/lib/session';
import type {
  FollowupStatus,
  ApiProjectOverview,
  ApiFolderCount,
  ApiFolderFiles,
  ApiRemovedFile,
  ApiRemovedRecord,
  FileFolderKey,
  ApiNotificationPreference,
  OrganisationRole,
  TeamResult,
  ApiSettings,
  ApiAttachment,
  ApiCalendar,
  ApiOversight,
  ApiDiscipline,
  ApiInbox,
  ApiOverview,
  SiteReportKind,
  ApiDocument,
  ApiDocumentRevision,
  ApiAdminProject,
  ApiEmailPage,
  ApiOrganisation,
  ApiUser,
  DocumentCategory,
  DownloadTicket,
  ApiAdminOverview,
  ApiAuditEntry,
  ApiAuditFilters,
  ApiAuditPage,
  ApiUserDetail,
  InviteResult,
  OneTimeLink,
  OrganisationType,
  PhaseHistoryEntry,
  ProjectPhase,
  ApiHistoryEntry,
  ApiInstruction,
  ApiInstructionResponse,
  ApiObservation,
  ApiSuggestion,
  SuggestionStatus,
  ApiExtension,
  ApiProgressReport,
  ApiReportRequest,
  ApiProgressReportDetail,
  ApiReportTemplate,
  SectionData,
  ApiProgressSummary,
  ApiRecommendation,
  ApiSimIndexEntry,
  ApiFollowup,
  ApiReply,
  ReplyDecision,
  ReplyStatus,
  ReplyType,
  ApiSimPage,
  ApiSiteVisit,
  AttachmentEntityType,
  AttachmentKind,
  RecommendationStance,
  ReportKind,
  ReportPayload,
  ReportRequestRole,
  WorkItem,
  InstructionType,
  InstructionStatus,
  Project,
  ProjectDetail,
  ProjectMember,
  ResponseKind,
  SiteVisitType,
  UploadTicket,
  UserStatus,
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

/** From a web address (or an old link made from a project's id) to the project: its id and its current address. */
export function useProjectLookup(key: string | undefined) {
  return useQuery({
    queryKey: ['project-lookup', key],
    queryFn: () => api<{ id: string; slug: string }>(`/projects/lookup/${encodeURIComponent(key!)}`),
    enabled: Boolean(key),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useMembers(projectId: string | undefined, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: [...base(projectId), 'members'],
    queryFn: () => api<ProjectMember[]>(`/projects/${projectId}/members`),
    enabled: Boolean(projectId) && enabled,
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


/* ------------------------- single records ------------------------------ */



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

export interface FolderFilter { recordId?: string; visitId?: string; from?: string; to?: string }

export function useFileFolders(projectId: string | undefined, { enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: [...base(projectId), 'file-folders'],
    queryFn: () => api<ApiFolderCount[]>(`/projects/${projectId}/files/folders`),
    enabled: Boolean(projectId) && enabled,
  });
}

export function useFolderFiles(projectId: string | undefined, folder: FileFolderKey | null, filter: FolderFilter = {}, limit = 60) {
  return useQuery({
    queryKey: [...base(projectId), 'folder-files', folder, filter, limit],
    queryFn: () => api<ApiFolderFiles>(`/projects/${projectId}/files`, { query: { folder: folder ?? undefined, limit, ...filter } }),
    enabled: Boolean(projectId && folder),
  });
}

/** Files a manager took down in the last 30 days. Only managers may ask; the server refuses anyone else. */
export function useRemovedFiles(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: [...base(projectId), 'removed-files'],
    queryFn: () => api<ApiRemovedFile[]>(`/projects/${projectId}/removed-files`),
    enabled: Boolean(projectId && enabled),
  });
}

export function useRemovedRecords(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: [...base(projectId), 'removed-records'],
    queryFn: () => api<ApiRemovedRecord[]>(`/projects/${projectId}/removed-records`),
    enabled: Boolean(projectId && enabled),
  });
}

/* ------------------------------ writes --------------------------------- */

function useRefresh(projectId: string) {
  const client = useQueryClient();
  // The first page's schedule and counts depend on what happens inside any project, so they are refreshed along with it.
  return (...parts: string[]) => {
    void client.invalidateQueries({ queryKey: OVERVIEW_KEY });
    return client.invalidateQueries({ queryKey: [...base(projectId), ...parts] });
  };
}





export function useApiSuggestions(projectId: string | undefined, { enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: [...base(projectId), 'suggestions'],
    queryFn: () => api<ApiSuggestion[]>(`/projects/${projectId}/suggestions`, { query: LIST }),
    enabled: Boolean(projectId) && enabled,
  });
}

/** Writes a suggestion (the client's own, or PLENG's on the client's behalf, naming whose). */
export function useCreateSuggestion(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (body: { description: string; locationText?: string; siteVisitId?: string; onBehalfOfName?: string }) =>
      api<ApiSuggestion>(`/projects/${projectId}/suggestions`, { method: 'POST', body }),
    // An inspection's page lists its suggestions too.
    onSuccess: () => Promise.all([refresh('suggestions'), refresh('sim')]),
  });
}

/** The project manager's decision. A decline needs a reason; a decision is made once. */
export function useDecideSuggestion(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; decision: Exclude<SuggestionStatus, 'submitted'>; reason?: string; writerId?: string }) =>
      api<ApiSuggestion>(`/projects/${projectId}/suggestions/${id}/decision`, { method: 'POST', body }),
    onSuccess: () => Promise.all([refresh('suggestions'), refresh('sim')]),
  });
}

export function useAssignSuggestionWriter(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ id, writerId }: { id: string; writerId: string | null }) => api<ApiSuggestion>(`/projects/${projectId}/suggestions/${id}/writer`, { method: 'POST', body: { writerId } }),
    onSuccess: () => Promise.all([refresh('suggestions'), refresh('sim')]),
  });
}

export function useCreateObservation(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (body: { description: string; locationText?: string; disciplineKey?: string; siteVisitId?: string }) =>
      api<ApiObservation>(`/projects/${projectId}/observations`, { method: 'POST', body }),
    // The Site Instruction Manual pages list observations too, so they are refreshed with the observations.
    onSuccess: () => Promise.all([refresh('observations'), refresh('sim')]),
  });
}

/** Edits an observation: it is marked as edited, and the change is recorded. A reason is needed only for a closed inspection's. */
export function useUpdateObservation(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; expectedVersion: number; reason?: string; description?: string; locationText?: string | null; disciplineKey?: string | null }) =>
      api<ApiObservation>(`/projects/${projectId}/observations/${id}`, { method: 'PATCH', body }),
    onSuccess: () => Promise.all([refresh('observations'), refresh('sim')]),
  });
}

export function useCreateInstruction(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (body: {
      title?: string; body: string; instructionType: InstructionType; dueDate: string; disciplineKey?: string;
      followsInstructionId?: string; siteVisitId?: string; observationId?: string; suggestionId?: string; assignedProjectOrganisationId?: string;
    }) => api<ApiInstruction>(`/projects/${projectId}/instructions`, { method: 'POST', body }),
    onSuccess: () => Promise.all([refresh('instructions'), refresh('sim')]),
  });
}

/** Edits an instruction the contractor has not acknowledged yet. A reason is required, and it is recorded in the history. */
export function useAmendInstruction(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; expectedVersion: number; reason: string; title?: string; body?: string; instructionType?: InstructionType; dueDate?: string; assignedProjectOrganisationId?: string }) =>
      api<ApiInstruction>(`/projects/${projectId}/instructions/${id}/amendments`, { method: 'POST', body }),
    onSuccess: () => Promise.all([refresh('instructions'), refresh('sim')]),
  });
}

/** Edits a draft instruction directly: it has not been issued, so nothing is marked and no reason is needed. */
export function useUpdateInstructionDraft(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; expectedVersion: number; title?: string; body?: string; instructionType?: InstructionType; dueDate?: string }) =>
      api<ApiInstruction>(`/projects/${projectId}/instructions/${id}`, { method: 'PATCH', body }),
    onSuccess: () => Promise.all([refresh('instructions'), refresh('sim')]),
  });
}

export function useTransitionInstruction(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ instructionId, to, comment }: { instructionId: string; to: InstructionStatus; comment?: string }) =>
      api<ApiInstruction>(`/projects/${projectId}/instructions/${instructionId}/transitions`, { method: 'POST', body: { to, comment } }),
    onSuccess: (_data, vars) => Promise.all([refresh('instructions'), refresh('instruction', vars.instructionId), refresh('sim')]),
  });
}

export function useRecordForContractor(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ instructionId, ...body }: { instructionId: string; contactUserId: string; action: string; method: string; happenedAt: string; note?: string }) =>
      api<{ done: string; reference: string; for: string }>(`/projects/${projectId}/instructions/${instructionId}/record-for-contractor`, { method: 'POST', body }),
    onSuccess: (_data, vars) => Promise.all([refresh('instructions'), refresh('instruction', vars.instructionId), refresh('sim')]),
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




/* ----------------------------- evidence -------------------------------- */

/**
 * Photo upload, in the three steps the backend defines:
 *   1. register the file (the server answers with a short-lived upload link),
 *   2. send the bytes straight to storage,
 *   3. confirm, so the server checks the file arrived intact.
 * Any failure throws; nothing is half-saved from the user's point of view.
 */
export interface UploadOptions {
  /** 'sim_page' marks a photo of a page of the physical Site Instruction Manual. */
  kind?: AttachmentKind;
  simPageNumber?: number;
  /** Who signed the page, as written on it (only for a page of the paper manual). */
  signatoryName?: string;
  signatoryOrganisation?: string;
  signatoryRole?: string;
  signedOn?: string;
  /** What the photo shows, in a few words. Taken from the photo's own tagline when left out. */
  caption?: string;
}

export async function uploadEvidence(
  projectId: string,
  entityType: AttachmentEntityType,
  entityId: string,
  original: File,
  options: UploadOptions = {},
): Promise<ApiAttachment> {
  const file = await prepareImage(original);
  const registered = await api<{ attachment: ApiAttachment; upload: UploadTicket | null }>(`/projects/${projectId}/attachments`, {
    method: 'POST',
    // The client id makes a retry after a dropped connection safe: it returns the same record.
    body: {
      entityType,
      entityId,
      filename: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      clientId: crypto.randomUUID(),
      ...((options.caption ?? getCaption(original)) ? { caption: options.caption ?? getCaption(original) } : {}),
      ...(options.kind ? { kind: options.kind } : {}),
      ...(options.simPageNumber ? { simPageNumber: options.simPageNumber } : {}),
      ...(options.signatoryName ? { signatoryName: options.signatoryName } : {}),
      ...(options.signatoryOrganisation ? { signatoryOrganisation: options.signatoryOrganisation } : {}),
      ...(options.signatoryRole ? { signatoryRole: options.signatoryRole } : {}),
      ...(options.signedOn ? { signedOn: options.signedOn } : {}),
    },
  });

  if (registered.upload) {
    let response: Response;
    try {
      response = await fetch(registered.upload.url, { method: registered.upload.method, headers: registered.upload.headers, body: file, credentials: 'omit' });
    } catch {
      throw new ApiError({ status: 0, code: 'UPLOAD_FAILED', message: 'The file could not be sent. Check your connection and try again.' });
    }
    if (!response.ok) throw new ApiError({ status: response.status, code: 'UPLOAD_FAILED', message: 'The file could not be stored. Please try again.' });
  }
  return api<ApiAttachment>(`/projects/${projectId}/attachments/${registered.attachment.id}/confirm`, { method: 'POST' });
}

export function useUploadEvidence(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ entityType, entityId, file, options }: { entityType: AttachmentEntityType; entityId: string; file: File; options?: UploadOptions }) =>
      uploadEvidence(projectId, entityType, entityId, file, options),
    onSuccess: (_data, vars) => {
      refresh('attachments', vars.entityType, vars.entityId);
      // A SIM page shows the files of its entries and of the visit itself. It was fetched when the entry was saved, which is
      // BEFORE its files finished uploading, so it must be fetched again or the new photos would only appear after a reload.
      refresh('sim');
    },
  });
}

/** A manager takes down any file of the project, with a reason; it can be brought back for 30 days. */
export function useTakeDownFile(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => api<{ id: string }>(`/projects/${projectId}/attachments/${id}/remove`, { method: 'POST', body: { reason } }),
    onSuccess: () => client.invalidateQueries({ queryKey: base(projectId) }),
  });
}

/** A manager takes an observation or a suggestion off the project, with a reason. It can be brought back at any time. */
export function useRemoveRecord(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id, reason }: { kind: 'observation' | 'suggestion'; id: string; reason: string }) =>
      api<{ id: string }>(`/projects/${projectId}/records/${kind}/${id}/remove`, { method: 'POST', body: { reason } }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: OVERVIEW_KEY });
      return client.invalidateQueries({ queryKey: base(projectId) });
    },
  });
}

export function useRestoreRecord(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id }: { kind: 'observation' | 'suggestion'; id: string }) => api<{ id: string }>(`/projects/${projectId}/records/${kind}/${id}/restore`, { method: 'POST' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: OVERVIEW_KEY });
      return client.invalidateQueries({ queryKey: base(projectId) });
    },
  });
}

export function useRestoreFile(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string }) => api<{ id: string }>(`/projects/${projectId}/attachments/${id}/restore`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: base(projectId) }),
  });
}

/** Takes back a file the signed-in person attached, while it has not been handed on. The server decides and says why not. */
export function useRemoveEvidence(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ id }: { id: string; entityType: AttachmentEntityType; entityId: string }) => api<{ id: string }>(`/projects/${projectId}/attachments/${id}`, { method: 'DELETE' }),
    onSuccess: (_data, vars) => {
      refresh('attachments', vars.entityType, vars.entityId);
      refresh('sim');
    },
  });
}

/** Corrects a page of the paper manual after it was filed: its number, and who signed it. Null or empty clears a detail. */
export function useUpdatePaperPage(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; simPageNumber?: number | null; signatoryName?: string | null; signatoryOrganisation?: string | null; signatoryRole?: string | null; signedOn?: string | null }) =>
      api<ApiAttachment>(`/projects/${projectId}/attachments/${id}`, { method: 'PATCH', body }),
    onSuccess: () => refresh('sim'),
  });
}

/* ------------------------- administration: organisations ------------------------- */

/** Only organisations in use, unless `all` asks for the ones switched off too (administrators). */
export function useOrganisations({ enabled = true, all = false }: Gate & { all?: boolean } = {}) {
  return useQuery({
    queryKey: ['organisations', all],
    queryFn: () => api<ApiOrganisation[]>('/organisations', { query: all ? { ...LIST, all: true } : LIST }),
    enabled,
  });
}

export function useUpdateOrganisation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; registrationNumber?: string | null; contactEmail?: string | null; contactPhone?: string | null; isActive?: boolean }) =>
      api<ApiOrganisation>(`/organisations/${id}`, { method: 'PATCH', body }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['organisations'] });
      void client.invalidateQueries({ queryKey: ['admin'] });
    },
  });
}

export function useCreateOrganisation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; type: OrganisationType; registrationNumber?: string; contactEmail?: string; contactPhone?: string }) =>
      api<ApiOrganisation>('/organisations', { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['organisations'] }),
  });
}

export function useSetOrganisationLogo() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, contentType, dataBase64 }: { id: string; contentType: 'image/png' | 'image/jpeg'; dataBase64: string }) =>
      api<{ hasLogo: boolean }>(`/organisations/${id}/logo`, { method: 'PUT', body: { contentType, dataBase64 } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['organisations'] }),
  });
}

export function useRemoveOrganisationLogo() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ hasLogo: boolean }>(`/organisations/${id}/logo`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['organisations'] }),
  });
}

/* ----------------------------- administration: disciplines ----------------------------- */

/** Every discipline, including those no longer offered: for the administrator. */
export function useAllDisciplines({ enabled = true }: Gate = {}) {
  return useQuery({ queryKey: ['disciplines', 'all'], queryFn: () => api<ApiDiscipline[]>('/admin/disciplines'), enabled });
}

export function useDisciplineActions() {
  const client = useQueryClient();
  const done = () => client.invalidateQueries({ queryKey: ['disciplines'] });
  return {
    create: useMutation({
      mutationFn: (body: { name: string; shortCode?: string }) => api<ApiDiscipline>('/admin/disciplines', { method: 'POST', body }),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: { id: string; name?: string; shortCode?: string | null; isActive?: boolean }) =>
        api<ApiDiscipline>(`/admin/disciplines/${id}`, { method: 'PATCH', body }),
      onSuccess: done,
    }),
  };
}

/* ----------------------------- administration: users ----------------------------- */

export function useUsers({ enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: ['users'],
    queryFn: () => api<ApiUser[]>('/users', { query: LIST }),
    enabled,
  });
}

export function useInviteUser() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { organisationId: string; email: string; fullName: string; phone?: string; jobTitle?: string; primaryDisciplineKey?: string; usualRoleKey?: string }) =>
      api<InviteResult>('/users', { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useUserDetail(userId: string | null) {
  return useQuery({
    queryKey: ['users', 'detail', userId],
    queryFn: () => api<ApiUserDetail>(`/users/${userId}`),
    enabled: Boolean(userId),
  });
}

export function useUpdateUser(userId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { fullName?: string; email?: string; phone?: string | null; jobTitle?: string | null; primaryDisciplineKey?: string | null; usualRoleKey?: string | null; organisationId?: string }) =>
      api<ApiUserDetail>(`/users/${userId}`, { method: 'PATCH', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useResendInvite() {
  return useMutation({
    mutationFn: ({ userId }: { userId: string }) => api<InviteResult>(`/users/${userId}/resend-invite`, { method: 'POST' }),
  });
}

/** Gives a platform role to someone just invited (the person is only known once the invitation exists). */
export function useGrantSystemRole() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, roleKey }: { userId: string; roleKey: string }) => api<ApiUserDetail>(`/users/${userId}/system-roles/${roleKey}`, { method: 'PUT' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useSetSystemRole(userId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ roleKey, grant }: { roleKey: string; grant: boolean }) =>
      api<ApiUserDetail>(`/users/${userId}/system-roles/${roleKey}`, { method: grant ? 'PUT' : 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useSetUserStatus() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: Extract<UserStatus, 'active' | 'disabled'> }) =>
      api<ApiUser>(`/users/${userId}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['users'] }),
  });
}

/** The reset link is returned once. The caller shows it to the administrator. */
export function useIssuePasswordReset() {
  return useMutation({
    mutationFn: ({ userId }: { userId: string }) => api<OneTimeLink>(`/users/${userId}/password-reset`, { method: 'POST' }),
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      api<unknown>('/auth/change-password', { method: 'POST', body }),
  });
}

/* ---------------------- administration: projects and members ---------------------- */

export function useCreateProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      reference: string;
      name: string;
      clientOrganisationId: string;
      contractorOrganisationId?: string;
      projectManagerUserId: string;
      clientPhase?: string;
      county?: string;
      budget?: number;
      description?: string;
      locationText?: string;
      beneficiary?: string;
      lifecyclePhase?: ProjectPhase;
      plannedStartDate?: string;
      plannedEndDate?: string;
    }) => api<Project>('/projects', { method: 'POST', body }),
    // The creator (ICT administrator or Project Lead) is not put on the project: the project manager they chose is.
    onSuccess: () => client.invalidateQueries({ queryKey: ['projects'] }),
  });
}

/** Moves a project to another phase. The project manager, Project Lead and ICT administrator may; the server refuses a stale version. */
export function useChangePhase(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { expectedVersion: number; toPhase: ProjectPhase; effectiveDate?: string; note?: string }) =>
      api<{ id: string; lifecyclePhase: ProjectPhase; version: number }>(`/projects/${projectId}/phase`, { method: 'POST', body }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['projects'] }),
        client.invalidateQueries({ queryKey: ['phase-history', projectId] }),
        client.invalidateQueries({ queryKey: ['notifications'] }),
      ]),
  });
}

/** PLENG only: how the project got to its phase. Switch it off for contractors and clients, who are refused. */
export function usePhaseHistory(projectId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['phase-history', projectId],
    queryFn: () => api<PhaseHistoryEntry[]>(`/projects/${projectId}/phase-history`),
    enabled: enabled && Boolean(projectId),
  });
}

/** Changes a project's details. The ICT administrator, the Project Lead and the project manager of that project may; the server refuses a stale version. */
export function useUpdateProject(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { expectedVersion: number; reason?: string; name?: string; description?: string | null; locationText?: string | null; beneficiary?: string | null; plannedStartDate?: string | null; plannedEndDate?: string | null; county?: string | null; clientPhase?: string | null; budget?: number | null }) =>
      api<Project>(`/projects/${projectId}`, { method: 'PATCH', body }),
    // A renamed project has a new address: the page it is open on moves to it once this is fetched again.
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: ['projects'] }), client.invalidateQueries({ queryKey: ['project-lookup'] })]),
  });
}

export function useAddProjectOrganisation(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { organisationId: string; projectRole: OrganisationRole }) =>
      api<{ id: string }>(`/projects/${projectId}/organisations`, { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: base(projectId) }),
  });
}

export function useAddMember(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { userId: string; roleKey: string; projectOrganisationId: string; disciplineKey?: string }) =>
      api<{ id: string }>(`/projects/${projectId}/members`, { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: base(projectId) }),
  });
}

/** Puts several ticked people on a project at once. Their organisations join the project by themselves. */
export function useAddTeam(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { people: { userId: string; roleKey: string; disciplineKey?: string }[]; organisationRoles?: Record<string, OrganisationRole> }) =>
      api<TeamResult>(`/projects/${projectId}/team`, { method: 'POST', body }),
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: base(projectId) }), client.invalidateQueries({ queryKey: ['projects'] })]),
  });
}

/** The administrator puts someone else in charge of a project (the project manager is on leave, or has left). */
export function useChangeProjectManager(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { userId: string; reason: string }) => api<ProjectMember[]>(`/projects/${projectId}/project-manager`, { method: 'POST', body }),
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: ['projects'] }), client.refetchQueries({ queryKey: SESSION_KEY })]),
  });
}

export function useSetEmailDelivery(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, mode }: { memberId: string; mode: 'receives' | 'copy_only' }) =>
      api<{ id: string; emailDelivery: string }>(`/projects/${projectId}/members/${memberId}/email-delivery`, { method: 'PATCH', body: { mode } }),
    onSuccess: () => client.invalidateQueries({ queryKey: base(projectId) }),
  });
}

export function useSetProjectAlerts(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { enabled?: boolean; pausedUntil?: string | null }) => api<{ alertsEnabled: boolean; alertsPausedUntil: string | null }>(`/projects/${projectId}/alerts`, { method: 'PATCH', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: base(projectId) }),
  });
}

export function useSetProjectEmailSwitches(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { closingToContractor?: boolean; closingToClient?: boolean; scheduledToTeam?: boolean }) => api<{ emailClosingContractor: boolean; emailClosingClient: boolean; emailScheduled: boolean }>(`/projects/${projectId}/email-switches`, { method: 'PATCH', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: base(projectId) }),
  });
}

export function useEndMember(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId }: { memberId: string }) => api<{ id: string }>(`/projects/${projectId}/members/${memberId}/end`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: base(projectId) }),
  });
}

/* -------------------------------- documents --------------------------------- */

export function useDocuments(projectId: string | undefined, { enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: [...base(projectId), 'documents'],
    queryFn: () => api<ApiDocument[]>(`/projects/${projectId}/documents`, { query: LIST }),
    enabled: Boolean(projectId) && enabled,
  });
}

export function useDocument(projectId: string | undefined, documentId: string | null) {
  return useQuery({
    queryKey: [...base(projectId), 'document', documentId],
    queryFn: () => api<ApiDocument>(`/projects/${projectId}/documents/${documentId}`),
    enabled: Boolean(projectId && documentId),
  });
}

export function useCreateDocument(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { category: DocumentCategory; title: string; disciplineKey?: string; visibility?: Visibility; revisionLabel?: string }) =>
      api<ApiDocument>(`/projects/${projectId}/documents`, { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: [...base(projectId), 'documents'] }),
  });
}

export function useAddRevision(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, revisionLabel }: { documentId: string; revisionLabel?: string }) =>
      api<ApiDocumentRevision>(`/projects/${projectId}/documents/${documentId}/revisions`, { method: 'POST', body: { revisionLabel } }),
    onSuccess: (_data, vars) => Promise.all([client.invalidateQueries({ queryKey: [...base(projectId), 'documents'] }), client.invalidateQueries({ queryKey: [...base(projectId), 'document', vars.documentId] })]),
  });
}

export function useDecideRevision(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, revisionId, decision, comment }: { documentId: string; revisionId: string; decision: 'approve' | 'reject'; comment?: string }) =>
      api<ApiDocumentRevision>(`/projects/${projectId}/documents/${documentId}/revisions/${revisionId}/decision`, { method: 'POST', body: { decision, comment } }),
    onSuccess: (_data, vars) => Promise.all([client.invalidateQueries({ queryKey: [...base(projectId), 'documents'] }), client.invalidateQueries({ queryKey: [...base(projectId), 'document', vars.documentId] })]),
  });
}

/** A short-lived link to download a stored file. Ask each time; never keep it. */
export function fetchDownloadLink(projectId: string, attachmentId: string) {
  return api<DownloadTicket>(`/projects/${projectId}/attachments/${attachmentId}/download`);
}


/* ------------------------- the Site Instruction Manual (SIM) ------------------------- */

export const OVERVIEW_KEY = ['overview'] as const;

/** One project's Overview page. Asked for again each time the page is opened, so it never shows yesterday's counts after work was done elsewhere. */
export function useProjectOverview(projectId: string | undefined, { enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: [...base(projectId), 'overview'],
    queryFn: () => api<ApiProjectOverview>(`/projects/${projectId}/overview`),
    enabled: Boolean(projectId) && enabled,
  });
}

/** The first page: the person's open inspections across projects, and per project what is open and what waits on them. */
export function useMyOverview({ enabled = true }: Gate = {}) {
  return useQuery({ queryKey: OVERVIEW_KEY, queryFn: () => api<ApiOverview>('/me/overview'), enabled, staleTime: 30_000 });
}

/** How many instructions are waiting on this person on a project (what the Site Instruction Book flags). */
export function useAwaitingYou(projectId: string): number {
  const overview = useMyOverview({ enabled: Boolean(projectId) });
  return overview.data?.projects.find((entry) => entry.projectId === projectId)?.awaitingYou ?? 0;
}

/** The management view across the projects the person oversees, for one month (YYYY-MM). */
export function useOversight(month: string, { enabled = true }: Gate = {}) {
  return useQuery({ queryKey: ['oversight', month], queryFn: () => api<ApiOversight>('/oversight/summary', { query: { month } }), enabled, staleTime: 60_000 });
}

/** What is happening between two days (YYYY-MM-DD) across the person's projects. The last answer stays on screen while the next month loads. */
export function useCalendar(from: string, to: string, projectId?: string, { enabled = true, history = false }: Gate & { history?: boolean } = {}) {
  return useQuery({
    queryKey: ['calendar', from, to, projectId ?? 'all', history],
    queryFn: () => api<ApiCalendar>('/calendar', { query: { from, to, ...(projectId ? { projectId } : {}), ...(history ? { history: 'true' } : {}) } }),
    enabled,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}

/** Opens an inspection on any project: the first page lets the person choose the project. */
export function useOpenInspection() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, ...body }: { projectId: string; visitType: SiteVisitType; purpose: string; locationText?: string; constructionStage?: string; scheduledAt?: string; startNow?: boolean; reportKinds?: SiteReportKind[]; emergencyReason?: string }) =>
      api<ApiSiteVisit>(`/projects/${projectId}/site-visits`, { method: 'POST', body }),
    onSuccess: (_visit, variables) =>
      Promise.all([client.invalidateQueries({ queryKey: OVERVIEW_KEY }), client.invalidateQueries({ queryKey: ['calendar'] }), client.invalidateQueries({ queryKey: [...base(variables.projectId), 'sim'] }), client.invalidateQueries({ queryKey: [...base(variables.projectId), 'site-visits'] })]),
  });
}

/** A project's SIM: one page per visit, with how much was recorded on each (counted for this person's audience). */
export function useSimPages(projectId: string | undefined, { enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: [...base(projectId), 'sim'],
    queryFn: () => api<ApiSimIndexEntry[]>(`/projects/${projectId}/sim`),
    enabled: Boolean(projectId) && enabled,
  });
}

/** The replies on an instruction: what the contractor said needs to change, and the answers. */
export function useReplies(projectId: string | undefined, instructionId: string | undefined) {
  return useQuery({
    queryKey: [...base(projectId), 'replies', instructionId],
    queryFn: () => api<ApiReply[]>(`/projects/${projectId}/instructions/${instructionId}/replies`),
    enabled: Boolean(projectId && instructionId),
  });
}

export function useReplyActions(projectId: string) {
  const refresh = useRefresh(projectId);
  const done = () => Promise.all([refresh('replies'), refresh('instructions')]);
  return {
    add: useMutation({
      mutationFn: ({ instructionId, ...body }: { instructionId: string; type: ReplyType; body: string; amount?: number; newDueDate?: string }) =>
        api<{ id: string }>(`/projects/${projectId}/instructions/${instructionId}/replies`, { method: 'POST', body }),
      onSuccess: done,
    }),
    decide: useMutation({
      mutationFn: ({ instructionId, replyId, ...body }: { instructionId: string; replyId: string; decision: ReplyDecision; note?: string }) =>
        api<{ status: ReplyStatus }>(`/projects/${projectId}/instructions/${instructionId}/replies/${replyId}/decision`, { method: 'POST', body }),
      onSuccess: done,
    }),
  };
}

/** The follow-up form of an inspection (its report once closed). */
export function useFollowup(projectId: string | undefined, visitId: string | undefined) {
  return useQuery({
    queryKey: [...base(projectId), 'followup', visitId],
    queryFn: () => api<ApiFollowup>(`/projects/${projectId}/site-visits/${visitId}/followup`),
    enabled: Boolean(projectId && visitId),
  });
}

/** Records how the work on one earlier instruction stands. The clerk of works saying "done" also verifies it on site. */
export function useSaveFollowup(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ visitId, instructionId, ...body }: { visitId: string; instructionId: string; status: FollowupStatus; note: string }) =>
      api<{ verified: boolean }>(`/projects/${projectId}/site-visits/${visitId}/followup/${instructionId}`, { method: 'PUT', body }),
    onSuccess: () => Promise.all([refresh('followup'), refresh('instructions'), refresh('sim')]),
  });
}

/** One visit's page: the visit, whether this person may write on it, and the entries they may see. */
export function useSimPage(projectId: string | undefined, visitId: string | undefined) {
  return useQuery({
    queryKey: [...base(projectId), 'sim', visitId],
    queryFn: () => api<ApiSimPage>(`/projects/${projectId}/sim/${visitId}`),
    enabled: Boolean(projectId && visitId),
  });
}


/* ------------------------ field reports, progress and time ------------------------ */

/** The figures on the project page. */
export function useProgressSummary(projectId: string | undefined, { enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: [...base(projectId), 'progress', 'summary'],
    queryFn: () => api<ApiProgressSummary>(`/projects/${projectId}/progress/summary`),
    enabled: Boolean(projectId) && enabled,
  });
}

export function useProgressReports(projectId: string | undefined) {
  return useQuery({
    queryKey: [...base(projectId), 'progress', 'reports'],
    queryFn: () => api<ApiProgressReport[]>(`/projects/${projectId}/progress/reports`, { query: { limit: 200 } }),
    enabled: Boolean(projectId),
  });
}

export function useProgressReport(projectId: string | undefined, reportId: string | undefined) {
  return useQuery({
    queryKey: [...base(projectId), 'progress', 'reports', reportId],
    queryFn: () => api<ApiProgressReportDetail>(`/projects/${projectId}/progress/reports/${reportId}`),
    enabled: Boolean(projectId && reportId),
  });
}

/** Requests for reports: all of them for the project manager, only those addressed to their role for the contractor and the clerk of works. */
export function useReportRequests(projectId: string | undefined, { enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: [...base(projectId), 'progress', 'requests'],
    queryFn: () => api<ApiReportRequest[]>(`/projects/${projectId}/progress/requests`, { query: { limit: 200 } }),
    enabled: Boolean(projectId) && enabled,
  });
}

export function useRequestActions(projectId: string) {
  const refresh = useRefresh(projectId);
  const done = () => refresh('progress');
  const at = (path: string) => `/projects/${projectId}/progress/requests${path}`;
  return {
    create: useMutation({
      mutationFn: (body: { requestedFromRole: ReportRequestRole; kind: ReportKind; periodStart: string; periodEnd: string; dueDate: string; note?: string }) => api<ApiReportRequest>(at(''), { method: 'POST', body }),
      onSuccess: done,
    }),
    skip: useMutation({ mutationFn: ({ id, expectedVersion, reason }: { id: string; expectedVersion: number; reason: string }) => api<ApiReportRequest>(at(`/${id}/skip`), { method: 'POST', body: { expectedVersion, reason } }), onSuccess: done }),
    cancel: useMutation({ mutationFn: ({ id, expectedVersion }: { id: string; expectedVersion: number }) => api<ApiReportRequest>(at(`/${id}/cancel`), { method: 'POST', body: { expectedVersion } }), onSuccess: done }),
  };
}

export function useExtensions(projectId: string | undefined, { enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: [...base(projectId), 'extensions'],
    queryFn: () => api<ApiExtension[]>(`/projects/${projectId}/extensions`, { query: { limit: 200 } }),
    enabled: Boolean(projectId) && enabled,
  });
}

export function useReportTemplate(projectId: string | undefined) {
  return useQuery({
    queryKey: [...base(projectId), 'report-template'],
    enabled: !!projectId,
    staleTime: 60 * 60 * 1000,
    queryFn: () => api<ApiReportTemplate>(`/projects/${projectId}/report-template`),
  });
}

/** Saves one section of a structured report. The server checks it alone, so one bad section never costs the others. */
export function useSaveSection(projectId: string) {
  const done = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ reportId, key, expectedVersion, data }: { reportId: string; key: string; expectedVersion: number; data: SectionData }) =>
      api<ApiProgressReportDetail>(`/projects/${projectId}/progress/reports/${reportId}/sections/${key}`, { method: 'PATCH', body: { expectedVersion, data } }),
    onSuccess: () => done('progress'),
  });
}

/** The project manager switches optional sections of the weekly report on or off for the project. */
export function useSetReportSections(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (sections: string[]) => api<ApiReportTemplate>(`/projects/${projectId}/report-sections`, { method: 'PUT', body: { sections } }),
    onSuccess: (template) => client.setQueryData([...base(projectId), 'report-template'], template),
  });
}

/** Every change to a report changes the figures too, so everything under "progress" is fetched again. */
export function useReportActions(projectId: string) {
  const refresh = useRefresh(projectId);
  const done = () => refresh('progress');
  const at = (path: string) => `/projects/${projectId}/progress/reports${path}`;
  return {
    create: useMutation({ mutationFn: (body: ReportPayload) => api<ApiProgressReport>(at(''), { method: 'POST', body }), onSuccess: done }),
    update: useMutation({
      // Only what changed. A null clears an optional figure or detail.
      mutationFn: ({ id, ...body }: { id: string; expectedVersion: number; periodStart?: string; periodEnd?: string; narrative?: string; reportedPercent?: number | null; workItems?: WorkItem[]; delaysConstraints?: string | null }) =>
        api<ApiProgressReport>(at(`/${id}`), { method: 'PATCH', body }),
      onSuccess: done,
    }),
    submit: useMutation({ mutationFn: ({ id, expectedVersion }: { id: string; expectedVersion: number }) => api<ApiProgressReport>(at(`/${id}/submit`), { method: 'POST', body: { expectedVersion } }), onSuccess: done }),
    recommend: useMutation({
      mutationFn: ({ id, stance, comment }: { id: string; stance: RecommendationStance; comment?: string }) => api<ApiRecommendation>(at(`/${id}/recommendations`), { method: 'POST', body: { stance, ...(comment ? { comment } : {}) } }),
      onSuccess: done,
    }),
    signOff: useMutation({
      mutationFn: ({ id, ...body }: { id: string; expectedVersion: number; verifiedPercent?: number; reason?: string; publish: boolean }) => api<ApiProgressReport>(at(`/${id}/sign-off`), { method: 'POST', body }),
      onSuccess: done,
    }),
    returnReport: useMutation({
      mutationFn: ({ id, ...body }: { id: string; expectedVersion: number; reason: string }) => api<ApiProgressReport>(at(`/${id}/return`), { method: 'POST', body }),
      onSuccess: done,
    }),
  };
}

export function useExtensionActions(projectId: string) {
  const refresh = useRefresh(projectId);
  // A decision changes the end date on the project page, so the figures are fetched again too.
  const done = () => Promise.all([refresh('extensions'), refresh('progress')]);
  const at = (path: string) => `/projects/${projectId}/extensions${path}`;
  return {
    request: useMutation({ mutationFn: (body: { requestedDays: number; reason: string }) => api<ApiExtension>(at(''), { method: 'POST', body }), onSuccess: done }),
    withdraw: useMutation({ mutationFn: ({ id, expectedVersion }: { id: string; expectedVersion: number }) => api<ApiExtension>(at(`/${id}/withdraw`), { method: 'POST', body: { expectedVersion } }), onSuccess: done }),
    decide: useMutation({
      mutationFn: ({ id, ...body }: { id: string; expectedVersion: number; decision: 'grant' | 'decline'; grantedDays?: number; reason?: string }) => api<ApiExtension>(at(`/${id}/decision`), { method: 'POST', body }),
      onSuccess: done,
    }),
  };
}


/** Opening and closing an inspection's SIM page. Nobody requests or approves one. */
export function useVisitActions(projectId: string) {
  const refresh = useRefresh(projectId);
  const client = useQueryClient();
  // The calendar shows when inspections are scheduled, so it follows every change to them.
  const done = () => Promise.all([refresh('site-visits'), refresh('sim'), refresh('instructions'), client.invalidateQueries({ queryKey: ['calendar'] })]);
  return {
    open: useMutation({
      mutationFn: (body: { visitType: SiteVisitType; purpose: string; locationText?: string; constructionStage?: string; scheduledAt?: string; startNow?: boolean; reportKinds?: SiteReportKind[]; emergencyReason?: string }) =>
        api<ApiSiteVisit>(`/projects/${projectId}/site-visits`, { method: 'POST', body }),
      onSuccess: done,
    }),
    /** A planned inspection is started on site: it becomes open. */
    start: useMutation({
      mutationFn: (visitId: string) => api<ApiSiteVisit>(`/projects/${projectId}/site-visits/${visitId}/start`, { method: 'POST', body: {} }),
      onSuccess: done,
    }),
    /** A planned inspection that will not take place. */
    cancel: useMutation({
      mutationFn: (visitId: string) => api<ApiSiteVisit>(`/projects/${projectId}/site-visits/${visitId}/cancel`, { method: 'POST', body: {} }),
      onSuccess: done,
    }),
    /** Ticks or unticks the checklist at the top of the page: site report, site instructions, site incident. */
    setReportKinds: useMutation({
      mutationFn: ({ visitId, reportKinds }: { visitId: string; reportKinds: SiteReportKind[] }) =>
        api<ApiSiteVisit>(`/projects/${projectId}/site-visits/${visitId}`, { method: 'PATCH', body: { reportKinds } }),
      onSuccess: done,
    }),
    close: useMutation({
      mutationFn: ({ visitId, ...body }: { visitId: string; attendedUserIds: string[]; issueInstructionIds?: string[]; discardInstructionIds?: string[] }) =>
        api<ApiSiteVisit>(`/projects/${projectId}/site-visits/${visitId}/close`, { method: 'POST', body }),
      onSuccess: done,
    }),
  };
}

/* ------------------------------ the inbox (bell) ------------------------------ */

export const INBOX_KEY = ['inbox'] as const;

/** The person's messages and how many are unread. Checked again every minute, and when they return to the tab. */
export function useInbox({ enabled = true }: Gate = {}) {
  return useQuery({
    queryKey: INBOX_KEY,
    queryFn: () => api<ApiInbox>('/me/notifications', { query: { limit: 50 } }),
    enabled,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });
}

export function useMarkNotificationRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ id: string }>(`/me/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: INBOX_KEY }),
  });
}

export function useMarkAllNotificationsRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ updated: number }>('/me/notifications/read-all', { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: INBOX_KEY }),
  });
}

/* ------------------------------ email settings (My account) ------------------------------ */

export const NOTIFICATION_PREFERENCES_KEY = ['notification-preferences'] as const;

export function useNotificationPreferences() {
  return useQuery({
    queryKey: NOTIFICATION_PREFERENCES_KEY,
    queryFn: () => api<{ categories: ApiNotificationPreference[] }>('/me/notification-preferences'),
    staleTime: 60_000,
  });
}

export function useSetNotificationPreference() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ category, emailEnabled }: { category: string; emailEnabled: boolean }) =>
      api<ApiNotificationPreference>(`/me/notification-preferences/${category}`, { method: 'PUT', body: { emailEnabled } }),
    onSuccess: () => client.invalidateQueries({ queryKey: NOTIFICATION_PREFERENCES_KEY }),
  });
}

/* ------------------------------ the email switch (Administration) ------------------------------ */

export const SETTINGS_KEY = ['settings'] as const;

export function useSettings({ enabled = true }: Gate = {}) {
  return useQuery({ queryKey: SETTINGS_KEY, queryFn: () => api<ApiSettings>('/settings'), enabled, staleTime: 30_000 });
}

export function useSetEmailEnabled() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => api<ApiSettings>('/settings/email', { method: 'PATCH', body: { enabled } }),
    onSuccess: (data) => client.setQueryData(SETTINGS_KEY, data),
  });
}

export type ThreadMode = 'inspection' | 'project' | 'separate';

export function useEmailPreferences() {
  return useQuery({ queryKey: ['email-preferences'], queryFn: () => api<{ threadMode: ThreadMode }>('/me/email-preferences'), staleTime: 60_000 });
}

export function useSetThreadMode() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (threadMode: ThreadMode) => api<{ threadMode: ThreadMode }>('/me/email-preferences', { method: 'PUT', body: { threadMode } }),
    onSuccess: (data) => client.setQueryData(['email-preferences'], data),
  });
}

export function useSetEmailSender() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: { provider?: 'google' | 'mailgun' | null; fromName?: string; replyToFallback?: string }) => api<ApiSettings>('/settings/email-sender', { method: 'PATCH', body: patch }),
    onSuccess: (data) => client.setQueryData(SETTINGS_KEY, data),
  });
}

export function useSendTestEmail() {
  return useMutation({ mutationFn: () => api<{ sentTo: string; mode: string }>('/settings/test-email', { method: 'POST' }) });
}

/* ------------------------------ administration ------------------------------ */

export function useAdminOverview({ enabled = true }: Gate = {}) {
  return useQuery({ queryKey: ['admin', 'overview'], queryFn: () => api<ApiAdminOverview>('/admin/overview'), enabled, staleTime: 30_000 });
}

export const AUDIT_PAGE = 50;

/** The audit trail, newest first, a page at a time. Dates are whole days in the viewer's time zone. */
export function useAuditLog(filters: ApiAuditFilters, { enabled = true }: Gate = {}) {
  return useInfiniteQuery({
    queryKey: ['audit', filters],
    enabled,
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<ApiAuditPage> => {
      const query: Record<string, string | number> = { limit: AUDIT_PAGE, offset: pageParam };
      for (const key of ['q', 'action', 'entityType', 'actorUserId', 'projectId'] as const) if (filters[key]) query[key] = filters[key]!;
      if (filters.from) query['from'] = new Date(`${filters.from}T00:00:00`).toISOString();
      if (filters.to) query['to'] = new Date(new Date(`${filters.to}T00:00:00`).getTime() + 86_400_000).toISOString();
      const { data, meta } = await apiEnvelope<ApiAuditEntry[]>('/audit-logs', { query });
      return { items: data, total: Number(meta['total'] ?? data.length) };
    },
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
}

export function useAuditFacets({ enabled = true }: Gate = {}) {
  return useQuery({ queryKey: ['audit', 'facets'], queryFn: () => api<{ actions: string[]; entityTypes: string[] }>('/audit-logs/facets'), enabled, staleTime: 60_000 });
}

export function useAdminProjects({ enabled = true }: Gate = {}) {
  return useQuery({ queryKey: ['admin', 'projects'], queryFn: () => api<ApiAdminProject[]>('/admin/projects'), enabled });
}

export const EMAIL_PAGE = 50;

/** The email outbox, newest first, a page at a time, optionally one status only. */
export function useEmailLog(status: string | undefined, { enabled = true }: Gate = {}) {
  return useInfiniteQuery({
    queryKey: ['admin', 'emails', status ?? 'all'],
    enabled,
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<ApiEmailPage> => {
      const query: Record<string, string | number> = { limit: EMAIL_PAGE, offset: pageParam };
      if (status) query['status'] = status;
      const { data, meta } = await apiEnvelope<ApiEmailPage['items']>('/admin/emails', { query });
      return { items: data, total: Number(meta['total'] ?? data.length), byStatus: (meta['byStatus'] ?? {}) as Record<string, number> };
    },
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
}

export function useRetryEmail() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<unknown>(`/admin/emails/${id}/retry`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}

/** A new invitation for a person added on site who has not set a password yet. The old link stops working. */
export function useRenewSiteInvite(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (memberId: string) =>
      api<{ userId: string; memberId: string; fullName: string; roleKey: string; invite: { token: string; expiresAt: string; emailed: boolean } }>(`/projects/${projectId}/members/${memberId}/invitation`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: base(projectId) }),
  });
}

/** Registers a contractor, client or beneficiary representative on site. Returns the invitation to hand over (once). */
export function useAddSitePerson(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { fullName: string; email: string; phone?: string; jobTitle?: string; roleKey: string; projectOrganisationId: string }) =>
      api<{ userId: string; memberId: string; fullName: string; roleKey: string; invite: { token: string; expiresAt: string; emailed: boolean } }>(`/projects/${projectId}/site-people`, { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: base(projectId) }),
  });
}
