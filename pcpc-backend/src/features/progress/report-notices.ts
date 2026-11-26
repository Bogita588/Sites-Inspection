/** The words used to tell people about reports and requests for them. */
import type { notifyReport } from '../notifications/index.js';

export const slash = (iso: string): string => iso.split('-').reverse().join('/');

const KIND_WORDS: Record<string, string> = { weekly: 'Weekly', biweekly: 'Two-weekly', monthly: 'Monthly', special: 'Special' };

/** "Weekly report, 16/11/2026 to 21/11/2026": the request, as it is named in a bell notice or an email. */
export const requestLabel = (request: { kind: string; periodStart: string; periodEnd: string }): string =>
  `${KIND_WORDS[request.kind] ?? 'Progress'} report, ${slash(request.periodStart)} to ${slash(request.periodEnd)}`;

export const requestNotice = (request: { id: string; kind: string; periodStart: string; periodEnd: string; dueDate: string; requestedFromRole: string }, actorUserId: string, projectId: string): Parameters<typeof notifyReport>[1] => ({
  event: 'report.requested',
  actorUserId,
  projectId,
  entity: { type: 'report_request', id: request.id },
  what: requestLabel(request),
  body: `Due ${slash(request.dueDate)}. Open Reports to start it.`,
  audience: { role: request.requestedFromRole as 'clerk_of_works' | 'contractor_representative' },
});
