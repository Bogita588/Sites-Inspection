import { z } from 'zod';
import { PROJECT_LIFECYCLE_PHASES, PROJECT_ORGANISATION_ROLES } from '../../shared/constants/database.js';

export const projectParams = z.object({ projectId: z.uuid() });

export const memberParams = z.object({ projectId: z.uuid(), memberId: z.uuid() });

export const createProjectBody = z.object({
  reference: z.string().trim().min(3).max(40),
  name: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional(),
  locationText: z.string().trim().max(500).optional(),
  lifecyclePhase: z.enum(PROJECT_LIFECYCLE_PHASES).optional(),
  plannedStartDate: z.iso.date().optional(),
  plannedEndDate: z.iso.date().optional(),
});

const CHANGEABLE_PROJECT_FIELDS = ['name', 'description', 'locationText', 'lifecyclePhase', 'plannedStartDate', 'plannedEndDate'] as const;

// Only the project manager changes a project's details. The reference is fixed once created, so it cannot be sent at all.
export const updateProjectBody = z
  .object({
    expectedVersion: z.number().int().min(1),
    reason: z.string().trim().min(3).max(1000).optional(),
    name: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    locationText: z.string().trim().max(500).nullable().optional(),
    lifecyclePhase: z.enum(PROJECT_LIFECYCLE_PHASES).optional(),
    plannedStartDate: z.iso.date().nullable().optional(),
    plannedEndDate: z.iso.date().nullable().optional(),
  })
  .strict()
  .refine((body) => CHANGEABLE_PROJECT_FIELDS.some((field) => body[field] !== undefined), { message: 'Send at least one field to change' });

export const addOrganisationBody = z.object({
  organisationId: z.uuid(),
  projectRole: z.enum(PROJECT_ORGANISATION_ROLES),
});

export const addMemberBody = z.object({
  userId: z.uuid(),
  roleKey: z.string().trim().min(2).max(60),
  projectOrganisationId: z.uuid(),
  disciplineKey: z.string().trim().min(2).max(60).optional(),
});

export type CreateProjectInput = z.infer<typeof createProjectBody>;
export type UpdateProjectInput = z.infer<typeof updateProjectBody>;
export type AddOrganisationInput = z.infer<typeof addOrganisationBody>;
export type AddMemberInput = z.infer<typeof addMemberBody>;
