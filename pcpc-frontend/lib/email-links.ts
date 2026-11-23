'use client';

/**
 * The links in emails that open an instruction without a password. The public page reads one; the project manager and the
 * administrators see who was sent a link, withdraw it, or send a fresh one.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, api } from '@/lib/api';
import { prepareImage } from '@/lib/image';
import type { ApiLinkContact, ApiLinkView, LinkAction } from '@/types/api';

export function useEmailLink(token: string) {
  return useQuery({
    queryKey: ['email-link', token],
    queryFn: () => api<ApiLinkView>(`/links/${encodeURIComponent(token)}`),
    // A link's answer does not change while the person reads it, and asking again counts as another open.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

export function useRequestNewLink(token: string) {
  return useMutation({
    mutationFn: () => api<{ received: true }>(`/links/${encodeURIComponent(token)}/request-new`, { method: 'POST' }),
  });
}

const contactsKey = (projectId: string, instructionId: string) => ['email-link-contacts', projectId, instructionId] as const;

export function useLinkContacts(projectId: string, instructionId: string, enabled: boolean) {
  return useQuery({
    queryKey: contactsKey(projectId, instructionId),
    queryFn: () => api<{ contacts: ApiLinkContact[] }>(`/projects/${projectId}/instructions/${instructionId}/links`),
    enabled,
  });
}

function useContactAction(projectId: string, instructionId: string, action: 'revoke' | 'renew') {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api<{ withdrawn: number }>(`/projects/${projectId}/instructions/${instructionId}/links/${userId}/${action}`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: contactsKey(projectId, instructionId) }),
  });
}

export const useRevokeLinks = (projectId: string, instructionId: string) => useContactAction(projectId, instructionId, 'revoke');
export const useRenewLink = (projectId: string, instructionId: string) => useContactAction(projectId, instructionId, 'renew');

/* ----------------------- acting through a link ----------------------- */

const PASS_HEADER = 'x-link-pass';

/** The server's own words (a wrong code, a link that is too old, a code already sent) are plain and are shown as they are, whatever the status. */
export function linkErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  if (error.isNetworkError) return 'No connection. Check your signal and try again.';
  if (error.status >= 500) return 'Something went wrong. Please try again.';
  return error.message || 'Something went wrong. Please try again.';
}

/** True when the page's pass has run out and the code step has to be done again. */
export const needsNewCode = (error: unknown): boolean => error instanceof ApiError && error.status === 403 && /confirm it is you/i.test(error.message);
const passKey = (token: string) => `pcpc-link-pass:${token.slice(0, 16)}`;

/** The pass is kept only for this browser tab, and only until it runs out. Storage may be unavailable, and that is fine. */
export function readStoredPass(token: string): string | null {
  try {
    const raw = window.sessionStorage.getItem(passKey(token));
    if (!raw) return null;
    const saved = JSON.parse(raw) as { pass: string; expiresAt: string };
    return new Date(saved.expiresAt).getTime() > Date.now() ? saved.pass : null;
  } catch {
    return null;
  }
}
export function storePass(token: string, pass: string, expiresAt: string): void {
  try {
    window.sessionStorage.setItem(passKey(token), JSON.stringify({ pass, expiresAt }));
  } catch {
    // The pass then lives in the page only: a reload asks for a new code.
  }
}
export function forgetPass(token: string): void {
  try {
    window.sessionStorage.removeItem(passKey(token));
  } catch {
    // Nothing to forget.
  }
}

export const useSendLinkCode = (token: string) =>
  useMutation({ mutationFn: () => api<{ sentTo: string }>(`/links/${encodeURIComponent(token)}/code`, { method: 'POST' }) });

export const useVerifyLinkCode = (token: string) =>
  useMutation({ mutationFn: (code: string) => api<{ pass: string; expiresAt: string }>(`/links/${encodeURIComponent(token)}/verify`, { method: 'POST', body: { code } }) });

export type LinkActionRequest = { action: 'acknowledge' | 'start_work' | 'submit_work'; note?: string } | { action: 'ask_question' | 'respond'; text: string };

export function useLinkAction(token: string, pass: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (request: LinkActionRequest) => api<{ done: LinkAction }>(`/links/${encodeURIComponent(token)}/actions`, { method: 'POST', body: request, headers: { [PASS_HEADER]: pass } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['email-link', token] }),
  });
}

/** Adds one file to the instruction: register, send the bytes to storage, confirm. The same three steps the app uses, with the pass instead of a sign-in. */
export async function uploadLinkFile(token: string, pass: string, instructionId: string, original: File): Promise<void> {
  const file = await prepareImage(original);
  const headers = { [PASS_HEADER]: pass };
  const base = `/links/${encodeURIComponent(token)}/files`;
  const registered = await api<{ attachment: { id: string }; upload: { url: string; method: string; headers: Record<string, string> } | null }>(base, {
    method: 'POST',
    headers,
    body: { entityType: 'instruction', entityId: instructionId, filename: file.name, mimeType: file.type, sizeBytes: file.size, clientId: crypto.randomUUID() },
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
}
