import { z } from 'zod';
import { ASSIGNABLE_PROJECT_ROLE_KEYS } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';

export const userParams = z.object({ userId: z.uuid() });

export const createUserBody = z.object({
  organisationId: z.uuid(),
  email: z.email().max(320),
  fullName: z.string().trim().min(2).max(200),
  phone: z.string().trim().max(50).optional(),
  jobTitle: z.string().trim().max(80).optional(),
  primaryDisciplineKey: z.string().trim().min(2).max(60).optional(),
  usualRoleKey: z.enum(ASSIGNABLE_PROJECT_ROLE_KEYS).optional(),
});

export const updateUserBody = z
  .object({
    fullName: z.string().trim().min(2).max(200).optional(),
    email: z.string().trim().pipe(z.email().max(320)).optional(),
    phone: z.string().trim().max(50).nullable().optional(),
    jobTitle: z.string().trim().max(80).nullable().optional(),
    primaryDisciplineKey: z.string().trim().min(2).max(60).nullable().optional(),
    usualRoleKey: z.enum(ASSIGNABLE_PROJECT_ROLE_KEYS).nullable().optional(),
    organisationId: z.uuid().optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'Nothing to change' });

export const ASSIGNABLE_SYSTEM_ROLES = ['ict_admin', 'main_consultant'] as const;
export const systemRoleParams = z.object({ userId: z.uuid(), roleKey: z.enum(ASSIGNABLE_SYSTEM_ROLES) });

export const statusBody = z.object({ status: z.enum(['active', 'disabled']) });

export const listQuery = paginationQuery.extend({ organisationId: z.uuid().optional() });

export type UpdateUserInput = z.infer<typeof updateUserBody>;
export type CreateUserInput = z.infer<typeof createUserBody>;
export type ListQuery = z.infer<typeof listQuery>;
