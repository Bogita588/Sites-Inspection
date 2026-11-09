import { z } from 'zod';
import { DEFECT_SEVERITIES, DEFECT_STATUSES, VISIBILITIES } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';

export const projectParams = z.object({ projectId: z.uuid() });
export const defectParams = z.object({ projectId: z.uuid(), defectId: z.uuid() });

export const createDefectBody = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(3).max(10_000),
  locationText: z.string().trim().max(500).optional(),
  severity: z.enum(DEFECT_SEVERITIES).default('medium'),
  dueDate: z.iso.date().optional(),
  siteVisitId: z.uuid().optional(),
  observationId: z.uuid().optional(),
  disciplineKey: z.string().trim().min(2).max(60).optional(),
  visibility: z.enum(VISIBILITIES).default('contractor'),
});

export const transitionBody = z.object({
  to: z.enum(DEFECT_STATUSES),
  comment: z.string().trim().max(2000).optional(),
  // Used when assigning or re-assigning.
  assignedProjectOrganisationId: z.uuid().optional(),
  assignedToUserId: z.uuid().optional(),
  dueDate: z.iso.date().optional(),
});

export const linkInstructionBody = z.object({ instructionId: z.uuid() });

export const listQuery = paginationQuery.extend({ status: z.enum(DEFECT_STATUSES).optional() });

export type CreateDefectInput = z.infer<typeof createDefectBody>;
export type TransitionInput = z.infer<typeof transitionBody>;
export type LinkInstructionInput = z.infer<typeof linkInstructionBody>;
export type ListQuery = z.infer<typeof listQuery>;
