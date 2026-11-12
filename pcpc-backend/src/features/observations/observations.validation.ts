import { z } from 'zod';
import { RECORD_CATEGORIES, VISIBILITIES } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';
import { booleanQuery } from '../../shared/utils/query-flags.js';

export const projectParams = z.object({ projectId: z.uuid() });
export const observationParams = z.object({ projectId: z.uuid(), observationId: z.uuid() });

export const createObservationBody = z.object({
  siteVisitId: z.uuid().optional(),
  description: z.string().trim().min(3).max(4000),
  locationText: z.string().trim().max(500).optional(),
  disciplineKey: z.string().trim().min(2).max(60).optional(),
  visibility: z.enum(VISIBILITIES).default('internal'),
  category: z.enum(RECORD_CATEGORIES).default('general'),
  // "Affects BOQ / has a financial impact": a marker for the quantity surveyor, with no calculation attached.
  affectsBoq: z.boolean().default(false),
});

const CHANGEABLE_OBSERVATION_FIELDS = ['description', 'locationText', 'disciplineKey', 'visibility', 'category', 'affectsBoq'] as const;

// The caller says which version they edited; a stale version is refused (nobody's change is silently overwritten).
export const updateObservationBody = z
  .object({
    expectedVersion: z.number().int().min(1),
    reason: z.string().trim().min(3).max(1000).optional(),
    description: z.string().trim().min(3).max(4000).optional(),
    locationText: z.string().trim().max(500).nullable().optional(),
    disciplineKey: z.string().trim().min(2).max(60).nullable().optional(),
    visibility: z.enum(VISIBILITIES).optional(),
    category: z.enum(RECORD_CATEGORIES).optional(),
    affectsBoq: z.boolean().optional(),
  })
  .refine((body) => CHANGEABLE_OBSERVATION_FIELDS.some((field) => body[field] !== undefined), { message: 'Send at least one field to change' });

export const listQuery = paginationQuery.extend({
  siteVisitId: z.uuid().optional(),
  category: z.enum(RECORD_CATEGORIES).optional(),
  affectsBoq: booleanQuery.optional(),
});

export type CreateObservationInput = z.infer<typeof createObservationBody>;
export type UpdateObservationInput = z.infer<typeof updateObservationBody>;
export type ListQuery = z.infer<typeof listQuery>;
