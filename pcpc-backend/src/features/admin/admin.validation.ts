import { z } from 'zod';
import { DELIVERY_STATUSES } from '../../shared/constants/database.js';
import { paginationQuery } from '../../shared/utils/pagination.js';

export const emailsQuery = paginationQuery.extend({ status: z.enum(DELIVERY_STATUSES).optional() });
export const deliveryParams = z.object({ deliveryId: z.uuid() });
export type EmailsQuery = z.infer<typeof emailsQuery>;
