import { z } from 'zod';
import { paginationQuery } from '../../shared/utils/pagination.js';

export const userParams = z.object({ userId: z.uuid() });

export const createUserBody = z.object({
  organisationId: z.uuid(),
  email: z.email().max(320),
  fullName: z.string().trim().min(2).max(200),
  phone: z.string().trim().max(50).optional(),
  primaryDisciplineKey: z.string().trim().min(2).max(60).optional(),
});

export const statusBody = z.object({ status: z.enum(['active', 'disabled']) });

export const listQuery = paginationQuery.extend({ organisationId: z.uuid().optional() });

export type CreateUserInput = z.infer<typeof createUserBody>;
export type ListQuery = z.infer<typeof listQuery>;
