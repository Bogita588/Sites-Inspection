import { z } from 'zod';
import { VISIBILITIES } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';

export const projectParams = z.object({ projectId: z.uuid() });
export const observationParams = z.object({ projectId: z.uuid(), observationId: z.uuid() });

export const createObservationBody = z.object({
  siteVisitId: z.uuid().optional(),
  description: z.string().trim().min(3).max(4000),
  locationText: z.string().trim().max(500).optional(),
  disciplineKey: z.string().trim().min(2).max(60).optional(),
  visibility: z.enum(VISIBILITIES).default('internal'),
});

export const listQuery = paginationQuery.extend({ siteVisitId: z.uuid().optional() });

export type CreateObservationInput = z.infer<typeof createObservationBody>;
export type ListQuery = z.infer<typeof listQuery>;
