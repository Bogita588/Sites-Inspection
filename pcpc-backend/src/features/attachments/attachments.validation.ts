import { z } from 'zod';
import { env } from '../../config/env.js';
import { ATTACHMENT_ENTITY_TYPES, ATTACHMENT_KINDS } from '../../shared/constants/database.js';
import { ALLOWED_MIME_TYPES, BYTES_PER_MB, isSimPageFormat, isVideo } from './attachments.constants.js';

// A SIM page belongs to a site record, never to a document revision.
const SIM_PAGE_PARENTS: readonly string[] = ['instruction', 'observation', 'site_visit'];

export const projectParams = z.object({ projectId: z.uuid() });
export const attachmentParams = z.object({ projectId: z.uuid(), attachmentId: z.uuid() });

const signatoryFields = {
  signatoryName: z.string().trim().min(1).max(120).optional(),
  signatoryOrganisation: z.string().trim().min(1).max(120).optional(),
  signatoryRole: z.string().trim().min(1).max(120).optional(),
  /** The date of the signature or acknowledgement. */
  signedOn: z.iso.date().optional(),
};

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
    // What the photo shows, in a few words. Optional.
    caption: z.string().trim().min(1).max(120).optional(),
    // 'sim_page' = a photo of a page of the physical Site Instruction Manual, attached to the record it belongs to.
    kind: z.enum(ATTACHMENT_KINDS).default('evidence'),
    simPageNumber: z.number().int().min(1).max(9999).optional(),
    // Who signed the page, as written on it. All optional, and only for a page of the paper manual.
    ...signatoryFields,
  })
  .superRefine((value, context) => {
    const limitMb = isVideo(value.mimeType) ? env.MAX_VIDEO_MB : env.MAX_UPLOAD_MB;
    if (value.sizeBytes > limitMb * BYTES_PER_MB) {
      context.addIssue({ code: 'custom', path: ['sizeBytes'], message: `${isVideo(value.mimeType) ? 'Videos' : 'Files'} can be at most ${limitMb} MB` });
    }
    if (value.kind === 'sim_page') {
      if (!SIM_PAGE_PARENTS.includes(value.entityType)) {
        context.addIssue({ code: 'custom', path: ['entityType'], message: 'A page of the paper manual is attached to an inspection, an instruction or an observation' });
      }
      if (!isSimPageFormat(value.mimeType)) {
        context.addIssue({ code: 'custom', path: ['mimeType'], message: 'A page of the paper manual must be a photo or a PDF' });
      }
    } else {
      if (value.simPageNumber !== undefined) context.addIssue({ code: 'custom', path: ['simPageNumber'], message: 'A page number only applies to a page of the paper manual' });
      if (value.signatoryName || value.signatoryOrganisation || value.signatoryRole || value.signedOn) {
        context.addIssue({ code: 'custom', path: ['signatoryName'], message: 'A signatory only applies to a page of the paper manual' });
      }
    }
  });

/** What a person may correct on a page of the paper manual after it was filed: its number and who signed it. */
export const updatePageBody = z
  .object({
    simPageNumber: z.number().int().min(1).max(9999).nullable().optional(),
    signatoryName: z.string().trim().max(120).nullable().optional(),
    signatoryOrganisation: z.string().trim().max(120).nullable().optional(),
    signatoryRole: z.string().trim().max(120).nullable().optional(),
    signedOn: z.iso.date().nullable().optional(),
  })
  .strict()
  .refine((body) => Object.values(body).some((value) => value !== undefined), { message: 'Send at least one field to change' });
export type UpdatePageInput = z.infer<typeof updatePageBody>;

export const listQuery = z.object({
  entityType: z.enum(ATTACHMENT_ENTITY_TYPES),
  entityId: z.uuid(),
  kind: z.enum(ATTACHMENT_KINDS).optional(),
});

export const FOLDER_KEYS = ['observations', 'instructions', 'reports_contractor', 'reports_clerk_of_works', 'sim_pages', 'suggestions'] as const;
export const filesQuery = z
  .object({
    folder: z.enum(FOLDER_KEYS),
    recordId: z.uuid().optional(),
    visitId: z.uuid().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    limit: z.coerce.number().int().min(1).max(200).default(60),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();
export type FilesQuery = z.infer<typeof filesQuery>;

export type RegisterInput = z.infer<typeof registerBody>;
export type ListQuery = z.infer<typeof listQuery>;

/** A manager takes down somebody else's file, and says why. */
export const takeDownBody = z.object({ reason: z.string().trim().min(3).max(500) });
export type TakeDownInput = z.infer<typeof takeDownBody>;
