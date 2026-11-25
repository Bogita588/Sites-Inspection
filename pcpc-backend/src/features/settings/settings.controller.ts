import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './settings.service.js';
import type { UpdateEmailInput, UpdateEmailSenderInput } from './settings.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });

export const get: RequestHandler = async (_request, response) => {
  sendSuccess(response, await service.getSettings());
};

export const updateEmail: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.setEmailEnabled(getAuth(request), request.body as UpdateEmailInput, meta(request)));
};

export const getAlerts: RequestHandler = async (_request, response) => {
  sendSuccess(response, await service.getAlertSettings());
};

export const updateAlerts: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.updateAlertSettings(getAuth(request), request.body, meta(request)));
};

export const resetAlerts: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.resetAlertSettings(getAuth(request), meta(request)));
};

export const testEmail: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.sendTestEmail(getAuth(request)));
};

export const updateEmailSender: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.updateEmailSender(getAuth(request), request.body as UpdateEmailSenderInput, meta(request)));
};

