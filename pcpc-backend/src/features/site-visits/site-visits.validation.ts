import { z } from 'zod';
import { OFFERED_SITE_VISIT_TYPES, RECORD_METHODS, SITE_REPORT_KINDS, SITE_VISIT_STATUSES } from '../../shared/constants/database.js';
import { openChoice } from '../../shared/utils/open-choice.js';
import { paginationQuery } from '../../shared/utils/pagination.js';

export const siteVisitParams = z.object({ projectId: z.uuid(), siteVisitId: z.uuid() });
export const projectParams = z.object({ projectId: z.uuid() });

/** Opening an inspection's SIM page. A project can have as many inspections as it needs, of any kind. */
export const openPageBody = z.object({
  visitType: openChoice(OFFERED_SITE_VISIT_TYPES).default('routine'),
  purpose: z.string().trim().min(3).max(2000),
  locationText: z.string().trim().max(500).optional(),
  constructionStage: z.string().trim().max(200).optional(),
  /** When the inspection takes place, if it is not now. */
  scheduledAt: z.iso.datetime({ offset: true }).optional(),
  /** True (the default): the inspection starts now, on site. False: it is planned for `scheduledAt` and started on site later. */
  startNow: z.boolean().default(true),
  /** Optional: why an emergency inspection was opened. Nobody approves it, so nothing is mandatory. */
  emergencyReason: z.string().trim().max(2000).optional(),
  /** The optional checklist at the top of the page: site report, site instructions, site incident. */
  reportKinds: z.array(z.enum(SITE_REPORT_KINDS)).max(3).optional(),
});

/** Ticking or unticking the checklist on an open page. */
export const updatePageBody = z.object({ reportKinds: z.array(z.enum(SITE_REPORT_KINDS)).max(3) }).strict();
export type UpdatePageInput = z.infer<typeof updatePageBody>;

/** The contractor's acknowledgement of the whole set, as the project manager writes it down after the closing meeting. */
export const acknowledgementBody = z.object({
  contactUserId: z.uuid(),
  method: z.enum(RECORD_METHODS).default('in_person'),
  /** When the contractor acknowledged (the meeting). */
  happenedAt: z.coerce.date(),
});

/**
 * Closing records who was present, and settles the inspection's draft instructions: each one is issued or discarded, none is left
 * over. When the contractor acknowledged the set at the meeting, that is recorded in the same step.
 */
export const closeBody = z.object({
  attendedUserIds: z.array(z.uuid()).min(1, 'Record who was present').max(100),
  issueInstructionIds: z.array(z.uuid()).max(200).default([]),
  discardInstructionIds: z.array(z.uuid()).max(200).default([]),
  acknowledgement: acknowledgementBody.optional(),
});

/** Acknowledging the set later. The contractor does it as themselves (no body); PLENG writes it down for them (body). */
export const acknowledgeSetBody = z.object({ acknowledgement: acknowledgementBody.optional() });

export const listQuery = paginationQuery.extend({ status: z.enum(SITE_VISIT_STATUSES).optional() });

export type OpenPageInput = z.infer<typeof openPageBody>;

export type CloseInput = z.infer<typeof closeBody>;
export type AcknowledgeSetInput = z.infer<typeof acknowledgeSetBody>;
export type ListQuery = z.infer<typeof listQuery>;
