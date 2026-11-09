import { z } from 'zod';
import { DOCUMENT_CATEGORIES, VISIBILITIES } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';

export const projectParams = z.object({ projectId: z.uuid() });
export const documentParams = z.object({ projectId: z.uuid(), documentId: z.uuid() });
export const revisionParams = z.object({ projectId: z.uuid(), documentId: z.uuid(), revisionId: z.uuid() });

export const createDocumentBody = z.object({
  category: z.enum(DOCUMENT_CATEGORIES),
  title: z.string().trim().min(3).max(200),
  disciplineKey: z.string().trim().min(2).max(60).optional(),
  visibility: z.enum(VISIBILITIES).default('contractor'),
  revisionLabel: z.string().trim().max(40).optional(),
});

export const addRevisionBody = z.object({ revisionLabel: z.string().trim().max(40).optional() });

export const decisionBody = z.object({
  decision: z.enum(['approve', 'reject']),
  comment: z.string().trim().max(2000).optional(),
});

export const listQuery = paginationQuery.extend({ category: z.enum(DOCUMENT_CATEGORIES).optional() });

export type CreateDocumentInput = z.infer<typeof createDocumentBody>;
export type AddRevisionInput = z.infer<typeof addRevisionBody>;
export type DecisionInput = z.infer<typeof decisionBody>;
export type ListQuery = z.infer<typeof listQuery>;
