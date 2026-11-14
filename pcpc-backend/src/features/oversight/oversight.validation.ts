import { z } from 'zod';

/** A calendar month, as YYYY-MM. Left out means the current month. */
export const summaryQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use a month like 2026-11').optional() });
export type SummaryQuery = z.infer<typeof summaryQuery>;
