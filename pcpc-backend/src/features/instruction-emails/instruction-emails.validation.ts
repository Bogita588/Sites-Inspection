import { z } from 'zod';

export const instructionParams = z.object({ projectId: z.uuid(), instructionId: z.uuid() });
export const emailParams = z.object({ projectId: z.uuid(), instructionId: z.uuid(), emailId: z.uuid() });

/** Which people to prepare for: whole parties (the contractor's when nothing is said) or named people. */
export const prepareBody = z
  .object({ parties: z.array(z.enum(['contractor', 'client', 'beneficiary'])).min(1).optional(), userIds: z.array(z.uuid()).min(1).max(50).optional(), reminder: z.boolean().optional() })
  .strict();
