import type { RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import * as service from './notifications.service.js';
import type { InboxQuery } from './notifications.validation.js';

export const inbox: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.inbox(getAuth(request).userId, request.query as unknown as InboxQuery));
};

export const markRead: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.markRead(getAuth(request).userId, String(request.params['notificationId'])));
};

export const markAllRead: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.markAllRead(getAuth(request).userId));
};
