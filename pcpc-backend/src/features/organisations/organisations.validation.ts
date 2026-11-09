import { z } from 'zod';
import { ORGANISATION_TYPES } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';

export const createOrganisationBody = z.object({
  name: z.string().trim().min(2).max(200),
  type: z.enum(ORGANISATION_TYPES),
  registrationNumber: z.string().trim().max(100).optional(),
  contactEmail: z.email().max(320).optional(),
  contactPhone: z.string().trim().max(50).optional(),
});

export const listQuery = paginationQuery.extend({ type: z.enum(ORGANISATION_TYPES).optional() });

export type CreateOrganisationInput = z.infer<typeof createOrganisationBody>;
export type ListQuery = z.infer<typeof listQuery>;
