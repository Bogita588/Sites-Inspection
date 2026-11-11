import { z } from 'zod';
import { SITE_VISIT_STATUSES, SITE_VISIT_TYPES } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';

export const siteVisitParams = z.object({ projectId: z.uuid(), siteVisitId: z.uuid() });
export const projectParams = z.object({ projectId: z.uuid() });

export const createSiteVisitBody = z.object({
  visitType: z.enum(SITE_VISIT_TYPES).default('routine'),
  purpose: z.string().trim().min(3).max(2000),
  locationText: z.string().trim().max(500).optional(),
  constructionStage: z.string().trim().max(200).optional(),
  scheduledAt: z.iso.datetime({ offset: true }).optional(),
  // Mandatory for an emergency visit, and only for an emergency visit.
  emergencyReason: z.string().trim().min(10, 'Say why this cannot wait (at least 10 characters)').max(2000).optional(),
}).superRefine((value, context) => {
  if (value.visitType === 'emergency' && !value.emergencyReason) {
    context.addIssue({ code: 'custom', path: ['emergencyReason'], message: 'A reason is required for an emergency visit' });
  }
  if (value.visitType !== 'emergency' && value.emergencyReason) {
    context.addIssue({ code: 'custom', path: ['emergencyReason'], message: 'Only an emergency visit has an emergency reason' });
  }
});

export const decisionBody = z.object({
  decision: z.enum(['approve', 'reject']),
  reason: z.string().trim().max(2000).optional(),
  scheduledAt: z.iso.datetime({ offset: true }).optional(),
  attendeeUserIds: z.array(z.uuid()).max(100).default([]),
});

export const completeBody = z.object({
  attendedUserIds: z.array(z.uuid()).max(100).default([]),
});

export const cancelBody = z.object({ reason: z.string().trim().max(2000).optional() });

export const listQuery = paginationQuery.extend({ status: z.enum(SITE_VISIT_STATUSES).optional() });

export type CreateSiteVisitInput = z.infer<typeof createSiteVisitBody>;
export type DecisionInput = z.infer<typeof decisionBody>;
export type CompleteInput = z.infer<typeof completeBody>;
export type CancelInput = z.infer<typeof cancelBody>;
export type ListQuery = z.infer<typeof listQuery>;
