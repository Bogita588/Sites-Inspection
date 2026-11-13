/**
 * lib/paper.ts
 *
 * The rules behind the paper manual section of an inspection's page, kept free of screens so they can be tested alone: numbering the
 * pages as they are photographed, describing who signed a page, and checking what is typed before it is sent.
 */
import type { ApiAttachment } from '@/types/api';

/** The pages of the paper manual among an inspection's files, in page order (unnumbered ones last). */
export function paperPages(files: ApiAttachment[]): ApiAttachment[] {
  return files
    .filter((file) => file.kind === 'sim_page')
    .sort((a, b) => (a.simPageNumber ?? Number.MAX_SAFE_INTEGER) - (b.simPageNumber ?? Number.MAX_SAFE_INTEGER) || a.createdAt.localeCompare(b.createdAt));
}

/** Everything else attached to the inspection itself (ordinary evidence). */
export const otherFiles = (files: ApiAttachment[]): ApiAttachment[] => files.filter((file) => file.kind !== 'sim_page');

/** The number the next photographed page should get: one more than the highest already filed. */
export function nextPageNumber(files: ApiAttachment[]): number {
  const numbers = paperPages(files).map((page) => page.simPageNumber ?? 0);
  return numbers.length === 0 ? 1 : Math.max(...numbers) + 1;
}

export const pageLabel = (file: Pick<ApiAttachment, 'simPageNumber'>): string => (file.simPageNumber ? `Page ${file.simPageNumber}` : 'Page (no number)');

/** "Peter Mwangi, Site agent, Kijani Builders", or null when nobody is named. */
export function signatoryLine(file: Pick<ApiAttachment, 'signatoryName' | 'signatoryOrganisation' | 'signatoryRole'>): string | null {
  const parts = [file.signatoryName, file.signatoryRole, file.signatoryOrganisation].filter((part): part is string => Boolean(part && part.trim()));
  return parts.length > 0 ? parts.join(', ') : null;
}

/** The date a page was signed, as "10 Nov 2026" (one format, whatever the computer's language is). */
export function signedOnLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** A page being filed, as typed: nothing is sent until the person files it. */
export interface PendingPage {
  key: string;
  file: File;
  pageNumber: string;
  signatoryName: string;
  signatoryOrganisation: string;
  signatoryRole: string;
  signedOn: string;
}

/** New pending pages for these files, numbered one after the pages already filed, and one after the other. */
export function pendingFor(files: File[], existing: ApiAttachment[], alreadyPending: PendingPage[] = []): PendingPage[] {
  const highestPending = Math.max(0, ...alreadyPending.map((item) => Number(item.pageNumber) || 0));
  let next = Math.max(nextPageNumber(existing), highestPending + 1);
  return files.map((file, index) => ({
    key: `${Date.now()}-${alreadyPending.length + index}-${file.name}`,
    file,
    pageNumber: String(next++),
    signatoryName: '',
    signatoryOrganisation: '',
    signatoryRole: '',
    signedOn: '',
  }));
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** What is wrong with a pending page, in plain words, or null when it can be filed. */
export function pendingProblem(item: Pick<PendingPage, 'pageNumber' | 'signedOn' | 'signatoryName' | 'signatoryOrganisation' | 'signatoryRole'>): string | null {
  const number = Number(item.pageNumber);
  if (!item.pageNumber.trim() || !Number.isInteger(number) || number < 1 || number > 9999) return 'Give the page a number from 1 to 9999.';
  if (item.signedOn && !DATE.test(item.signedOn)) return 'The date is not a valid date.';
  for (const text of [item.signatoryName, item.signatoryOrganisation, item.signatoryRole]) if (text.trim().length > 120) return 'Keep names and roles under 120 characters.';
  return null;
}

/** The options for filing one pending page: its number, and only the signatory details that were filled in. */
export function uploadOptionsFor(item: PendingPage): { kind: 'sim_page'; simPageNumber: number; signatoryName?: string; signatoryOrganisation?: string; signatoryRole?: string; signedOn?: string } {
  const text = (value: string) => value.trim();
  return {
    kind: 'sim_page',
    simPageNumber: Number(item.pageNumber),
    ...(text(item.signatoryName) ? { signatoryName: text(item.signatoryName) } : {}),
    ...(text(item.signatoryOrganisation) ? { signatoryOrganisation: text(item.signatoryOrganisation) } : {}),
    ...(text(item.signatoryRole) ? { signatoryRole: text(item.signatoryRole) } : {}),
    ...(item.signedOn ? { signedOn: item.signedOn } : {}),
  };
}
