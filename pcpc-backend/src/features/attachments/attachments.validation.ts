import { z } from 'zod';
import { env } from '../../config/env.js';
import { ATTACHMENT_ENTITY_TYPES } from '../../shared/constants/database.js';
import { ALLOWED_MIME_TYPES, BYTES_PER_MB } from './attachments.constants.js';

export const projectParams = z.object({ projectId: z.uuid() });
export const attachmentParams = z.object({ projectId: z.uuid(), attachmentId: z.uuid() });

export const registerBody = z.object({
  entityType: z.enum(ATTACHMENT_ENTITY_TYPES),
  entityId: z.uuid(),
  filename: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .refine((name) => !/[/\\]/.test(name), 'filename must not contain slashes'),
  mimeType: z.enum(ALLOWED_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(env.MAX_UPLOAD_MB * BYTES_PER_MB),
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/i, 'must be a hex SHA-256').optional(),
  clientId: z.string().trim().min(8).max(64).optional(),
});

export const listQuery = z.object({
  entityType: z.enum(ATTACHMENT_ENTITY_TYPES),
  entityId: z.uuid(),
});

export type RegisterInput = z.infer<typeof registerBody>;
export type ListQuery = z.infer<typeof listQuery>;
