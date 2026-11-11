import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './settings.service.js';
import type { UpdateEmailInput } from './settings.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });

export const get: RequestHandler = async (_request, response) => {
  sendSuccess(response, await service.getSettings());
};

export const updateEmail: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.setEmailEnabled(getAuth(request), request.body as UpdateEmailInput, meta(request)));
};
