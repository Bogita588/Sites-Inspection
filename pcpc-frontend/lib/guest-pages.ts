'use client';

/**
 * Guest pages: the way the contractor, the client and the beneficiary work, with no account. The public page reads one and acts through it
 * (after a code sent to their own email); the project manager makes, extends and withdraws them from the inspection.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, api } from '@/lib/api';
import { prepareImage } from '@/lib/image';
import type { ApiCreatedGuestPage, ApiGuestPage, ApiGuestView } from '@/types/api';

const PASS_HEADER = 'x-link-pass';
const guestBase = (token: string) => `/guest/${encodeURIComponent(token)}`;

export function useGuestPage(token: string) {
  return useQuery({
    queryKey: ['guest-page', token],
    queryFn: () => api<ApiGuestView>(guestBase(token)),
    // Asking again counts as another open, so it is only asked again when something was sent.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

export const useSendGuestCode = (token: string) => useMutation({ mutationFn: () => api<{ sentTo: string; devCode?: string }>(`${guestBase(token)}/code`, { method: 'POST' }) });

export const useVerifyGuestCode = (token: string) =>
  useMutation({ mutationFn: (code: string) => api<{ pass: string; expiresAt: string }>(`${guestBase(token)}/verify`, { method: 'POST', body: { code } }) });

export type GuestActionRequest =
  | { action: 'report_done' | 'verify' | 'send_back'; instructionId: string; note: string }
  | { action: 'reply'; instructionId: string; kind: 'response' | 'question'; text: string }
  | { action: 'suggest'; description: string; locationText?: string };

/** Where a file goes: one instruction, or one of the guest's own suggestions. */
export type GuestFileTarget = { instructionId: string } | { suggestionId: string };

export function useGuestAction(token: string, pass: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (request: GuestActionRequest) => api<{ done: string; reference: string; id?: string }>(`${guestBase(token)}/actions`, { method: 'POST', body: request, headers: { [PASS_HEADER]: pass } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['guest-page', token] }),
  });
}

/**
 * Adds one photo or document: register, send the bytes to storage, confirm. The same three steps the app uses, with the pass instead of a
 * sign-in. The page is refreshed afterwards so it shows what was sent.
 */
export function useGuestFile(token: string, pass: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ target, file: original }: { target: GuestFileTarget; file: File }): Promise<void> => {
      const file = await prepareImage(original);
      const headers = { [PASS_HEADER]: pass };
      const base = `${guestBase(token)}/files`;
      const registered = await api<{ attachment: { id: string }; upload: { url: string; method: string; headers: Record<string, string> } | null }>(base, {
        method: 'POST',
        headers,
        body: { ...target, filename: file.name, mimeType: file.type, sizeBytes: file.size, clientId: crypto.randomUUID() },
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
      await api(`${base}/${registered.attachment.id}/confirm`, { method: 'POST', headers });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['guest-page', token] }),
  });
}

/* ----------------------- the project manager's side ----------------------- */

const pagesKey = (projectId: string, visitId: string) => ['guest-pages', projectId, visitId] as const;

export function useGuestPages(projectId: string, visitId: string, enabled: boolean) {
  return useQuery({ queryKey: pagesKey(projectId, visitId), queryFn: () => api<ApiGuestPage[]>(`/projects/${projectId}/site-visits/${visitId}/guest-pages`), enabled });
}

export function useCreateGuestPage(projectId: string, visitId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (recipientUserId: string) => api<ApiCreatedGuestPage>(`/projects/${projectId}/site-visits/${visitId}/guest-pages`, { method: 'POST', body: { recipientUserId } }),
    onSuccess: () => client.invalidateQueries({ queryKey: pagesKey(projectId, visitId) }),
  });
}

function usePageAction(projectId: string, visitId: string, action: 'extend' | 'revoke') {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (pageId: string) => api<{ id: string }>(`/projects/${projectId}/guest-pages/${pageId}/${action}`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: pagesKey(projectId, visitId) }),
  });
}
export const useExtendGuestPage = (projectId: string, visitId: string) => usePageAction(projectId, visitId, 'extend');
export const useRevokeGuestPage = (projectId: string, visitId: string) => usePageAction(projectId, visitId, 'revoke');

/** The address a guest opens. Built from where the app is running, so it works in development and in production. */
export const guestLink = (token: string): string => `${window.location.origin}/g/${token}`;
