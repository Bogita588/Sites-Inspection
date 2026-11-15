import type { RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import * as service from './calendar.service.js';
import type { CalendarQuery } from './calendar.validation.js';

export const calendar: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.calendar(getAuth(request), request.query as unknown as CalendarQuery));
};
