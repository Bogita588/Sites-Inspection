import { z } from 'zod';

export const disciplineParams = z.object({ disciplineId: z.uuid() });

const shortCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{1,12}$/, 'Use letters, numbers and underscores, up to 12');

export const createDisciplineBody = z
  .object({
    name: z.string().trim().min(2).max(80),
    shortCode: shortCode.optional(),
    /** Whether someone of this discipline may be a project's project manager. */
    mayBePm: z.boolean().default(true),
  })
  .strict();

export const updateDisciplineBody = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    shortCode: shortCode.nullable().optional(),
    mayBePm: z.boolean().optional(),
    /** A discipline is never deleted (old records point at it). Making it inactive stops it being offered. */
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((body) => Object.values(body).some((value) => value !== undefined), { message: 'Send at least one field to change' });

export type CreateDisciplineInput = z.infer<typeof createDisciplineBody>;
export type UpdateDisciplineInput = z.infer<typeof updateDisciplineBody>;
