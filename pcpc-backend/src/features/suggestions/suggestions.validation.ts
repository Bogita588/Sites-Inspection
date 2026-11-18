import { z } from 'zod';
import { SUGGESTION_DECISIONS, SUGGESTION_STATUSES } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';

export const projectParams = z.object({ projectId: z.uuid() });
export const suggestionParams = z.object({ projectId: z.uuid(), suggestionId: z.uuid() });

export const createSuggestionBody = z.object({
  /** Optional: a suggestion may be written during an inspection or at any other time. */
  siteVisitId: z.uuid().optional(),
  description: z.string().trim().min(3).max(4000),
  locationText: z.string().trim().max(500).optional(),
  /** Required when PLENG writes it for the client (who in the client's team said it); not allowed when the client writes it. */
  onBehalfOfName: z.string().trim().min(2).max(200).optional(),
});

export const decisionBody = z
  .object({
    decision: z.enum(SUGGESTION_DECISIONS),
    reason: z.string().trim().min(3).max(2000).optional(),
  })
  .refine((body) => body.decision !== 'declined' || Boolean(body.reason), { path: ['reason'], message: 'Say why the suggestion is declined' });

export const listQuery = paginationQuery.extend({
  siteVisitId: z.uuid().optional(),
  status: z.enum(SUGGESTION_STATUSES).optional(),
});

export type CreateSuggestionInput = z.infer<typeof createSuggestionBody>;
export type DecisionInput = z.infer<typeof decisionBody>;
export type ListQuery = z.infer<typeof listQuery>;
