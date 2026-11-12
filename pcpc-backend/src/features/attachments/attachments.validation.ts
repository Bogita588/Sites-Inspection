import { z } from 'zod';
import { env } from '../../config/env.js';
import { ATTACHMENT_ENTITY_TYPES, ATTACHMENT_KINDS } from '../../shared/constants/database.js';
import { ALLOWED_MIME_TYPES, BYTES_PER_MB, isSimPageFormat, isVideo } from './attachments.constants.js';

// A SIM page belongs to a site record, never to a document revision.
const SIM_PAGE_PARENTS: readonly string[] = ['instruction', 'observation', 'defect', 'site_visit'];

export const projectParams = z.object({ projectId: z.uuid() });
export const attachmentParams = z.object({ projectId: z.uuid(), attachmentId: z.uuid() });

export const registerBody = z
  .object({
    entityType: z.enum(ATTACHMENT_ENTITY_TYPES),
    entityId: z.uuid(),
    filename: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .refine((name) => !/[/\\]/.test(name), 'filename must not contain slashes'),
    mimeType: z.enum(ALLOWED_MIME_TYPES),
    // The limit depends on the kind of file (see the check below); this is only the outer bound.
    sizeBytes: z.number().int().positive().max(Math.max(env.MAX_UPLOAD_MB, env.MAX_VIDEO_MB) * BYTES_PER_MB),
    checksumSha256: z.string().regex(/^[a-f0-9]{64}$/i, 'must be a hex SHA-256').optional(),
    clientId: z.string().trim().min(8).max(64).optional(),
    // 'sim_page' = a photo of a page of the physical Site Instruction Manual, attached to the record it belongs to.
    kind: z.enum(ATTACHMENT_KINDS).default('evidence'),
    simPageNumber: z.number().int().min(1).max(9999).optional(),
  })
  .superRefine((value, context) => {
    const limitMb = isVideo(value.mimeType) ? env.MAX_VIDEO_MB : env.MAX_UPLOAD_MB;
    if (value.sizeBytes > limitMb * BYTES_PER_MB) {
      context.addIssue({ code: 'custom', path: ['sizeBytes'], message: `${isVideo(value.mimeType) ? 'Videos' : 'Files'} can be at most ${limitMb} MB` });
    }
    if (value.kind === 'sim_page') {
      if (!SIM_PAGE_PARENTS.includes(value.entityType)) {
        context.addIssue({ code: 'custom', path: ['entityType'], message: 'A SIM page photo is attached to a visit, an instruction, an observation or a defect' });
      }
      if (!isSimPageFormat(value.mimeType)) {
        context.addIssue({ code: 'custom', path: ['mimeType'], message: 'A SIM page must be a photo or a PDF' });
      }
    } else if (value.simPageNumber !== undefined) {
      context.addIssue({ code: 'custom', path: ['simPageNumber'], message: 'A page number only applies to a SIM page' });
    }
  });

export const listQuery = z.object({
  entityType: z.enum(ATTACHMENT_ENTITY_TYPES),
  entityId: z.uuid(),
  kind: z.enum(ATTACHMENT_KINDS).optional(),
});

export type RegisterInput = z.infer<typeof registerBody>;
export type ListQuery = z.infer<typeof listQuery>;
