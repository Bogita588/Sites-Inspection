import type { RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './admin.service.js';
import type { EmailsQuery } from './admin.validation.js';

export const overview: RequestHandler = async (_request, response) => {
  sendSuccess(response, await service.overview());
};

export const projects: RequestHandler = async (_request, response) => {
  sendSuccess(response, await service.projectsTable());
};

export const emails: RequestHandler = async (request, response) => {
  const page = await service.emailLog(request.query as unknown as EmailsQuery);
  sendSuccess(response, page.items, 200, { total: page.total, byStatus: page.byStatus });
};

export const retryEmail: RequestHandler = async (request, response) => {
  await service.retryEmail(getAuth(request), String(request.params['deliveryId']), { requestId: String(request.id ?? 'unknown') });
  sendSuccess(response, { ok: true });
};
