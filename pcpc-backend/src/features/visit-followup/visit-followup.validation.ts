import { z } from 'zod';
import { FOLLOWUP_STATUSES } from '../../shared/constants/database.js';

export const visitParams = z.object({ projectId: z.uuid(), siteVisitId: z.uuid() });
export const lineParams = z.object({ projectId: z.uuid(), siteVisitId: z.uuid(), instructionId: z.uuid() });

/** How the work on one earlier instruction stands, and what was seen. The photographs are attached to the instruction as evidence. */
export const saveLineBody = z.object({
  status: z.enum(FOLLOWUP_STATUSES),
  note: z.string().trim().min(3, 'Say what you saw').max(2000),
});
export type SaveLineInput = z.infer<typeof saveLineBody>;
