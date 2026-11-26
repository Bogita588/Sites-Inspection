import { z } from 'zod';
import { EXTENSION_STATUSES, PROGRESS_REPORT_STATUSES, RECOMMENDATION_STANCES, REPORT_KINDS, REPORT_REQUEST_ROLES, REPORT_REQUEST_STATUSES } from '../../shared/constants/database.js';

export const projectParams = z.object({ projectId: z.uuid() });
export const reportParams = z.object({ projectId: z.uuid(), reportId: z.uuid() });
export const requestParams = z.object({ projectId: z.uuid(), requestId: z.uuid() });
export const extensionParams = z.object({ projectId: z.uuid(), extensionId: z.uuid() });

const percent = z.number().min(0).max(100);
const expectedVersion = z.number().int().min(1);
const reasonText = z.string().trim().min(5).max(2000);

const workItem = z.object({ name: z.string().trim().min(1).max(120), percent });

const page = {
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
};

export const createReportBody = z
  .object({
    periodStart: z.iso.date(),
    periodEnd: z.iso.date(),
    /** The request this report answers, when it was asked for. */
    requestId: z.uuid().optional(),
    /** Start the structured weekly report (clerk of works only). Until the new form replaces the old one, the old report is the default. */
    structured: z.boolean().default(false),
    narrative: z.string().trim().max(10000).default(''),
    reportedPercent: percent.optional(),
    workItems: z.array(workItem).max(50).default([]),
    delaysConstraints: z.string().trim().max(5000).optional(),
  })
  .strict()
  .refine((body) => body.periodEnd >= body.periodStart, { path: ['periodEnd'], message: 'The period cannot end before it starts' });

const EDITABLE_FIELDS = ['periodStart', 'periodEnd', 'narrative', 'reportedPercent', 'workItems', 'delaysConstraints'] as const;
export const updateReportBody = z
  .object({
    expectedVersion,
    periodStart: z.iso.date().optional(),
    periodEnd: z.iso.date().optional(),
    narrative: z.string().trim().max(10000).optional(),
    reportedPercent: percent.nullable().optional(),
    workItems: z.array(workItem).max(50).optional(),
    delaysConstraints: z.string().trim().max(5000).nullable().optional(),
  })
  .strict()
  .refine((body) => EDITABLE_FIELDS.some((field) => body[field] !== undefined), { message: 'Send at least one field to change' });

export const sectionParams = z.object({ projectId: z.uuid(), reportId: z.uuid(), sectionKey: z.string().min(1).max(40) });
export const sectionBody = z.object({ expectedVersion, data: z.unknown() }).strict();

export const reportSectionsBody = z.object({ sections: z.array(z.string().min(1).max(40)).max(20) }).strict();

export const versionBody = z.object({ expectedVersion }).strict();
export const returnBody = z.object({ expectedVersion, reason: reasonText }).strict();
export const signOffBody = z
  .object({
    expectedVersion,
    /** The project manager's own figure. Left out, the reported figure is accepted as it stands. */
    verifiedPercent: percent.optional(),
    /** Required whenever the verified figure differs from the reported one. */
    reason: reasonText.optional(),
    /** Publish to every party on the project (the default), or keep the report's current audience. */
    publish: z.boolean().default(true),
  })
  .strict();

export const recommendationBody = z
  .object({ stance: z.enum(RECOMMENDATION_STANCES), comment: z.string().trim().max(2000).optional() })
  .strict()
  .refine((body) => body.stance !== 'query' || (body.comment ?? '').length >= 3, { path: ['comment'], message: 'Say what you are querying' });

export const reportListQuery = z.object({ status: z.enum(PROGRESS_REPORT_STATUSES).optional(), ...page });

export const createRequestBody = z
  .object({
    requestedFromRole: z.enum(REPORT_REQUEST_ROLES),
    kind: z.enum(REPORT_KINDS),
    periodStart: z.iso.date(),
    periodEnd: z.iso.date(),
    dueDate: z.iso.date(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((body) => body.periodEnd >= body.periodStart, { path: ['periodEnd'], message: 'The period cannot end before it starts' });
export const skipRequestBody = z.object({ expectedVersion, reason: z.string().trim().min(3).max(500) }).strict();
export const requestListQuery = z.object({ status: z.enum(REPORT_REQUEST_STATUSES).optional(), ...page });

export const createExtensionBody = z
  .object({ requestedDays: z.number().int().min(1).max(730), reason: z.string().trim().min(10).max(3000) })
  .strict();
export const decideExtensionBody = z
  .object({
    expectedVersion,
    decision: z.enum(['grant', 'decline']),
    /** What is granted, which may differ from what was asked. Left out, the full request is granted. */
    grantedDays: z.number().int().min(1).max(730).optional(),
    reason: reasonText.optional(),
  })
  .strict();
export const extensionListQuery = z.object({ status: z.enum(EXTENSION_STATUSES).optional(), ...page });

export type CreateReportInput = z.infer<typeof createReportBody>;
export type SectionInput = z.infer<typeof sectionBody>;
export type ReportSectionsInput = z.infer<typeof reportSectionsBody>;
export type UpdateReportInput = z.infer<typeof updateReportBody>;
export type SignOffInput = z.infer<typeof signOffBody>;
export type RecommendationInput = z.infer<typeof recommendationBody>;
export type ReportListQuery = z.infer<typeof reportListQuery>;
export type CreateRequestInput = z.infer<typeof createRequestBody>;
export type SkipRequestInput = z.infer<typeof skipRequestBody>;
export type RequestListQuery = z.infer<typeof requestListQuery>;
export type CreateExtensionInput = z.infer<typeof createExtensionBody>;
export type DecideExtensionInput = z.infer<typeof decideExtensionBody>;
export type ExtensionListQuery = z.infer<typeof extensionListQuery>;
