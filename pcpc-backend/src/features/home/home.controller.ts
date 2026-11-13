import type { RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import * as service from './home.service.js';

export const overview: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.overview(getAuth(request)));
};
