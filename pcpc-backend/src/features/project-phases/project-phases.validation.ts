import { z } from 'zod';
import { PROJECT_LIFECYCLE_PHASES } from '../../shared/constants/database.js';

export const phaseParams = z.object({ projectId: z.uuid() });

// The new phase, the day it really began (today when left out; earlier is allowed, the future is not) and a note.
// The note is required when putting a project On Hold or reopening a closed one; the service checks that.
export const changePhaseBody = z
  .object({
    expectedVersion: z.number().int().min(1),
    toPhase: z.enum(PROJECT_LIFECYCLE_PHASES),
    effectiveDate: z.iso.date().optional(),
    note: z.string().trim().min(3, 'Write at least a few words').max(1000).optional(),
  })
  .strict();
export type ChangePhaseInput = z.infer<typeof changePhaseBody>;
