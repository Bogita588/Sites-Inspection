import type { RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import * as service from './oversight.service.js';
import type { SummaryQuery } from './oversight.validation.js';

export const summary: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.summary(getAuth(request), request.query as unknown as SummaryQuery));
};
