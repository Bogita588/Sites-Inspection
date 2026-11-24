import { z } from 'zod';

export const KINDS = ['observation', 'suggestion'] as const;
export type RecordKind = (typeof KINDS)[number];

export const recordParams = z.object({ projectId: z.uuid(), kind: z.enum(KINDS), recordId: z.uuid() });
export const projectParams = z.object({ projectId: z.uuid() });
export const removeBody = z.object({ reason: z.string().trim().min(3).max(500) });
export type RemoveInput = z.infer<typeof removeBody>;
