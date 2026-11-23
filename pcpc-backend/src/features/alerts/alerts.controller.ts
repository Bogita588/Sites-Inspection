import type { RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import * as service from './alerts.preferences.js';

export const get: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getPreferences(getAuth(request)));
};
export const save: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.savePreferences(getAuth(request), request.body));
};
