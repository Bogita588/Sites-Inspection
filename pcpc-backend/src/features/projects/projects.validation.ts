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
export type AddOrganisationInput = z.infer<typeof addOrganisationBody>;
export type AddMemberInput = z.infer<typeof addMemberBody>;
