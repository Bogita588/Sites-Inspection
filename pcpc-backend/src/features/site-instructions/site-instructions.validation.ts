import { z } from 'zod';
import { INSTRUCTION_PRIORITIES, INSTRUCTION_STATUSES, INSTRUCTION_TYPES, RESPONSE_KINDS, VISIBILITIES } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';
import { booleanQuery } from '../../shared/utils/query-flags.js';

export const projectParams = z.object({ projectId: z.uuid() });
export const instructionParams = z.object({ projectId: z.uuid(), instructionId: z.uuid() });

export const createInstructionBody = z.object({
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(3).max(10_000),
  /** What the instruction is for. Required. */
  instructionType: z.enum(INSTRUCTION_TYPES),
  // When left out, the type decides: health and safety, suspension and statutory instructions start as 'high', site logistics as 'low'.
  priority: z.enum(INSTRUCTION_PRIORITIES).optional(),
  // When left out, the type decides: a design change starts flagged for the quantity surveyor, everything else does not.
  affectsBoq: z.boolean().optional(),
  /** Required: the clerk of works verifies before it, and it cannot be chased without one. */
  dueDate: z.iso.date(),
  siteVisitId: z.uuid().optional(),
  observationId: z.uuid().optional(),
  disciplineKey: z.string().trim().min(2).max(60).optional(),
  assignedProjectOrganisationId: z.uuid().optional(),
  visibility: z.enum(VISIBILITIES).default('all_parties'),
});

// Only drafts can be edited, and the caller must say which version they edited.
export const updateDraftBody = z.object({
  expectedVersion: z.number().int().min(1),
  title: z.string().trim().min(3).max(200).optional(),
  body: z.string().trim().min(3).max(10_000).optional(),
  priority: z.enum(INSTRUCTION_PRIORITIES).optional(),
  instructionType: z.enum(INSTRUCTION_TYPES).optional(),
  affectsBoq: z.boolean().optional(),
  // A draft may not lose its deadline: it can be changed, not removed.
  dueDate: z.iso.date().optional(),
  assignedProjectOrganisationId: z.uuid().nullable().optional(),
});

const AMENDABLE_FIELDS = ['title', 'body', 'priority', 'dueDate', 'assignedProjectOrganisationId', 'instructionType', 'affectsBoq'] as const;

// Changing an instruction that has already been issued. A reason is required: the contractor will see it in the history.
export const amendInstructionBody = z
  .object({
    expectedVersion: z.number().int().min(1),
    reason: z.string().trim().min(5, 'Say why the instruction is being amended').max(1000),
    title: z.string().trim().min(3).max(200).optional(),
    body: z.string().trim().min(3).max(10_000).optional(),
    priority: z.enum(INSTRUCTION_PRIORITIES).optional(),
    // The deadline can be moved, never removed.
    dueDate: z.iso.date().optional(),
    assignedProjectOrganisationId: z.uuid().nullable().optional(),
    // Changing what an issued instruction is for is an amendment like any other: it needs the reason above.
    instructionType: z.enum(INSTRUCTION_TYPES).optional(),
    affectsBoq: z.boolean().optional(),
  })
  .refine((value) => AMENDABLE_FIELDS.some((field) => value[field] !== undefined), { message: 'Send at least one field to change' });

export const transitionBody = z.object({
  to: z.enum(INSTRUCTION_STATUSES),
  comment: z.string().trim().max(2000).optional(),
});

export const responseBody = z.object({
  kind: z.enum(RESPONSE_KINDS),
  body: z.string().trim().min(1).max(5000),
});

export const listQuery = paginationQuery.extend({
  status: z.enum(INSTRUCTION_STATUSES).optional(),
  siteVisitId: z.uuid().optional(),
  instructionType: z.enum(INSTRUCTION_TYPES).optional(),
  affectsBoq: booleanQuery.optional(),
});

export type CreateInstructionInput = z.infer<typeof createInstructionBody>;
export type UpdateDraftInput = z.infer<typeof updateDraftBody>;
export type AmendInstructionInput = z.infer<typeof amendInstructionBody>;
export type TransitionInput = z.infer<typeof transitionBody>;
export type ListQuery = z.infer<typeof listQuery>;
export type ResponseInput = z.infer<typeof responseBody>;
