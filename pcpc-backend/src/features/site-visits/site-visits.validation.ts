import { z } from 'zod';
import { OFFERED_SITE_VISIT_TYPES, SITE_REPORT_KINDS, SITE_VISIT_STATUSES } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';

export const siteVisitParams = z.object({ projectId: z.uuid(), siteVisitId: z.uuid() });
export const projectParams = z.object({ projectId: z.uuid() });

/** Opening an inspection's SIM page. A project can have as many inspections as it needs, of any kind. */
export const openPageBody = z.object({
  visitType: z.enum(OFFERED_SITE_VISIT_TYPES).default('routine'),
  purpose: z.string().trim().min(3).max(2000),
  locationText: z.string().trim().max(500).optional(),
  constructionStage: z.string().trim().max(200).optional(),
  /** When the inspection takes place, if it is not now. */
  scheduledAt: z.iso.datetime({ offset: true }).optional(),
  /** Optional: why an emergency inspection was opened. Nobody approves it, so nothing is mandatory. */
  emergencyReason: z.string().trim().max(2000).optional(),
  /** The optional checklist at the top of the page: site report, site instructions, site incident. */
  reportKinds: z.array(z.enum(SITE_REPORT_KINDS)).max(3).optional(),
});

/** Ticking or unticking the checklist on an open page. */
export const updatePageBody = z.object({ reportKinds: z.array(z.enum(SITE_REPORT_KINDS)).max(3) }).strict();
export type UpdatePageInput = z.infer<typeof updatePageBody>;

/** Closing records who was present. At least one person must have been. */
export const closeBody = z.object({
  attendedUserIds: z.array(z.uuid()).min(1, 'Record who was present').max(100),
});

export const listQuery = paginationQuery.extend({ status: z.enum(SITE_VISIT_STATUSES).optional() });

export type OpenPageInput = z.infer<typeof openPageBody>;
export type CloseInput = z.infer<typeof closeBody>;
export type ListQuery = z.infer<typeof listQuery>;
