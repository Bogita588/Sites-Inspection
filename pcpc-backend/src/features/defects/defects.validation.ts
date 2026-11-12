import { z } from 'zod';
import { DEFECT_SEVERITIES, DEFECT_STATUSES, RECORD_CATEGORIES, VISIBILITIES } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';
import { booleanQuery } from '../../shared/utils/query-flags.js';

export const projectParams = z.object({ projectId: z.uuid() });
export const defectParams = z.object({ projectId: z.uuid(), defectId: z.uuid() });

export const createDefectBody = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(3).max(10_000),
  locationText: z.string().trim().max(500).optional(),
  // When left out: health and safety defects start as 'high', everything else as 'medium'.
  severity: z.enum(DEFECT_SEVERITIES).optional(),
  category: z.enum(RECORD_CATEGORIES).default('general'),
  affectsBoq: z.boolean().default(false),
  dueDate: z.iso.date().optional(),
  siteVisitId: z.uuid().optional(),
  observationId: z.uuid().optional(),
  disciplineKey: z.string().trim().min(2).max(60).optional(),
  visibility: z.enum(VISIBILITIES).default('contractor'),
});

const CHANGEABLE_DEFECT_FIELDS = ['title', 'description', 'locationText', 'severity', 'category', 'affectsBoq', 'dueDate', 'disciplineKey', 'visibility'] as const;

// A defect can be edited until it is closed. The caller says which version they edited.
export const updateDefectBody = z
  .object({
    expectedVersion: z.number().int().min(1),
    reason: z.string().trim().min(3).max(1000).optional(),
    title: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().min(3).max(10_000).optional(),
    locationText: z.string().trim().max(500).nullable().optional(),
    severity: z.enum(DEFECT_SEVERITIES).optional(),
    category: z.enum(RECORD_CATEGORIES).optional(),
    affectsBoq: z.boolean().optional(),
    dueDate: z.iso.date().nullable().optional(),
    disciplineKey: z.string().trim().min(2).max(60).nullable().optional(),
    visibility: z.enum(VISIBILITIES).optional(),
  })
  .refine((body) => CHANGEABLE_DEFECT_FIELDS.some((field) => body[field] !== undefined), { message: 'Send at least one field to change' });

export const transitionBody = z.object({
  to: z.enum(DEFECT_STATUSES),
  comment: z.string().trim().max(2000).optional(),
  // Used when assigning or re-assigning.
  assignedProjectOrganisationId: z.uuid().optional(),
  assignedToUserId: z.uuid().optional(),
  dueDate: z.iso.date().optional(),
});

export const linkInstructionBody = z.object({ instructionId: z.uuid() });

export const listQuery = paginationQuery.extend({
  status: z.enum(DEFECT_STATUSES).optional(),
  siteVisitId: z.uuid().optional(),
  category: z.enum(RECORD_CATEGORIES).optional(),
  affectsBoq: booleanQuery.optional(),
});

export type CreateDefectInput = z.infer<typeof createDefectBody>;
export type UpdateDefectInput = z.infer<typeof updateDefectBody>;
export type TransitionInput = z.infer<typeof transitionBody>;
export type LinkInstructionInput = z.infer<typeof linkInstructionBody>;
export type ListQuery = z.infer<typeof listQuery>;
