import { z } from 'zod';
import { paginationQuery } from '../../shared/utils/pagination.js';

const when = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const searchQuery = paginationQuery.extend({
  actorUserId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  entityType: z.string().trim().min(1).max(80).optional(),
  action: z.string().trim().min(1).max(120).optional(),
  q: z.string().trim().min(1).max(100).optional(),
  from: when.optional(),
  to: when.optional(),
});
export type SearchQuery = z.infer<typeof searchQuery>;
