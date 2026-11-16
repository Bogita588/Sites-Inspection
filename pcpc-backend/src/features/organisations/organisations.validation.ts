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

export const listQuery = paginationQuery.extend({
  type: z.enum(ORGANISATION_TYPES).optional(),
  /** The administrator's list also shows organisations that are switched off. */
  all: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});

export const organisationParams = z.object({ organisationId: z.uuid() });

/** What may be edited. The kind of organisation is fixed: projects rely on it. Null clears a detail. */
export const updateOrganisationBody = z
  .object({
    name: z.string().trim().min(2).max(200).optional(),
    registrationNumber: z.string().trim().max(100).nullable().optional(),
    contactEmail: z.email().max(320).nullable().optional(),
    contactPhone: z.string().trim().max(50).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'Nothing to change' });
export type UpdateOrganisationInput = z.infer<typeof updateOrganisationBody>;

export type CreateOrganisationInput = z.infer<typeof createOrganisationBody>;
export type ListQuery = z.infer<typeof listQuery>;

/** A logo is sent as base64 in JSON. PNG or JPEG; the file itself is checked by its first bytes, not by what it claims to be. */
export const MAX_LOGO_BYTES = 300 * 1024;
export const logoBody = z.object({
  contentType: z.enum(['image/png', 'image/jpeg']),
  dataBase64: z.string().min(20).max(Math.ceil((MAX_LOGO_BYTES * 4) / 3) + 8),
});
export type LogoInput = z.infer<typeof logoBody>;
