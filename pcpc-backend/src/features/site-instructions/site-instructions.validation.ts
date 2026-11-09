import { z } from 'zod';
import { INSTRUCTION_PRIORITIES, INSTRUCTION_STATUSES, RESPONSE_KINDS, VISIBILITIES } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';

export const projectParams = z.object({ projectId: z.uuid() });
export const instructionParams = z.object({ projectId: z.uuid(), instructionId: z.uuid() });

export const createInstructionBody = z.object({
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(3).max(10_000),
  priority: z.enum(INSTRUCTION_PRIORITIES).default('medium'),
  dueDate: z.iso.date().optional(),
  siteVisitId: z.uuid().optional(),
  observationId: z.uuid().optional(),
  disciplineKey: z.string().trim().min(2).max(60).optional(),
  assignedProjectOrganisationId: z.uuid().optional(),
  visibility: z.enum(VISIBILITIES).default('contractor'),
});

// Only drafts can be edited, and the caller must say which version they edited.
export const updateDraftBody = z.object({
  expectedVersion: z.number().int().min(1),
  title: z.string().trim().min(3).max(200).optional(),
  body: z.string().trim().min(3).max(10_000).optional(),
  priority: z.enum(INSTRUCTION_PRIORITIES).optional(),
  dueDate: z.iso.date().nullable().optional(),
  assignedProjectOrganisationId: z.uuid().nullable().optional(),
});

export const transitionBody = z.object({
  to: z.enum(INSTRUCTION_STATUSES),
  comment: z.string().trim().max(2000).optional(),
});

export const responseBody = z.object({
  kind: z.enum(RESPONSE_KINDS),
  body: z.string().trim().min(1).max(5000),
});

export const listQuery = paginationQuery.extend({ status: z.enum(INSTRUCTION_STATUSES).optional() });

export type CreateInstructionInput = z.infer<typeof createInstructionBody>;
export type UpdateDraftInput = z.infer<typeof updateDraftBody>;
export type TransitionInput = z.infer<typeof transitionBody>;
export type ListQuery = z.infer<typeof listQuery>;
export type ResponseInput = z.infer<typeof responseBody>;
