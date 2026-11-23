'use client';

/**
 * The email to the contractor about an issued instruction, prepared here and sent from the issuer's own mail app (or from the platform).
 * The words and each contact's personal link come from the server; this file only opens them in the mail app or Gmail.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

import { api } from '@/lib/api';

export type EmailParty = 'contractor' | 'client' | 'beneficiary';
export interface EmailDraft {
  emailId: string;
  contactUserId: string;
  party: EmailParty;
  name: string;
  to: string;
  /** The project team, and the colleagues of the same organisation who are only copied. */
  cc: string[];
  subject: string;
  body: string;
}
export interface PreparedEmails {
  reference: string;
  drafts: EmailDraft[];
}
/** Whole parties, or named people. The contractor's representatives when nothing is said. */
export interface PrepareRequest {
  parties?: EmailParty[];
  userIds?: string[];
  /** A reminder rather than the issue email. */
  reminder?: boolean;
}
export type EmailState = 'not_prepared' | 'prepared' | 'draft_opened' | 'sent_confirmed' | 'sent_platform' | 'copy_only';
export interface EmailContact {
  contactUserId: string;
  party: EmailParty;
  /** For someone who is only copied: the people whose email they are copied on. */
  copiedOn: string[];
  name: string;
  email: string;
  emailId: string | null;
  state: EmailState;
  preparedAt: string | null;
  confirmedAt: string | null;
  confirmedByName: string | null;
}

/** A link that opens the person's own mail app with everything filled in. The text is plain, so it is carried as it is. */
export function mailtoUrl(draft: Pick<EmailDraft, 'to' | 'subject' | 'body'>, cc: string[]): string {
  const query = [...(cc.length > 0 ? [`cc=${encodeURIComponent(cc.join(','))}`] : []), `subject=${encodeURIComponent(draft.subject)}`, `body=${encodeURIComponent(draft.body)}`];
  return `mailto:${encodeURIComponent(draft.to).replace('%40', '@')}?${query.join('&')}`;
}

/** The same draft, as a new message in Gmail on the web. */
export function gmailUrl(draft: Pick<EmailDraft, 'to' | 'subject' | 'body'>, cc: string[]): string {
  const query = [`view=cm`, `fs=1`, `to=${encodeURIComponent(draft.to)}`, ...(cc.length > 0 ? [`cc=${encodeURIComponent(cc.join(','))}`] : []), `su=${encodeURIComponent(draft.subject)}`, `body=${encodeURIComponent(draft.body)}`];
  return `https://mail.google.com/mail/?${query.join('&')}`;
}

const base = (projectId: string, instructionId: string) => `/projects/${projectId}/instructions/${instructionId}/emails`;
const statusKey = (projectId: string, instructionId: string) => ['instruction-emails', projectId, instructionId] as const;

export function useEmailStatus(projectId: string, instructionId: string, enabled = true) {
  return useQuery({
    queryKey: statusKey(projectId, instructionId),
    queryFn: () => api<{ contacts: EmailContact[] }>(base(projectId, instructionId)),
    enabled,
  });
}

export function useEmailActions(projectId: string, instructionId: string) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: statusKey(projectId, instructionId) });
  const prepare = useMutation({ mutationFn: (request: PrepareRequest | void) => api<PreparedEmails>(base(projectId, instructionId), { method: 'POST', body: request ?? {} }), onSuccess: refresh });
  const opened = useMutation({ mutationFn: (emailId: string) => api<{ emailId: string }>(`${base(projectId, instructionId)}/${emailId}/opened`, { method: 'POST', body: {} }), onSuccess: refresh });
  const confirm = useMutation({ mutationFn: (emailId: string) => api<{ emailId: string }>(`${base(projectId, instructionId)}/${emailId}/confirm`, { method: 'POST', body: {} }), onSuccess: refresh });
  const send = useMutation({ mutationFn: (emailId: string) => api<{ emailId: string; sentTo: string }>(`${base(projectId, instructionId)}/${emailId}/send`, { method: 'POST', body: {} }), onSuccess: refresh });
  return { prepare, opened, confirm, send };
}

/* The instruction that was just issued, so the page can open the email panel whichever way it was issued. */
let justIssued: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function announceIssued(instructionId: string): void {
  justIssued = instructionId;
  emit();
}
export function clearIssued(): void {
  justIssued = null;
  emit();
}
export function useJustIssued(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => justIssued,
    () => null,
  );
}
