import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './attachments.service.js';
import type { ListQuery, RegisterInput, UpdatePageInput } from './attachments.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const projectId = (request: Request): string => String(request.params['projectId']);
const attachmentId = (request: Request): string => String(request.params['attachmentId']);

export const register: RequestHandler = async (request, response) => {
  const result = await service.register(getAuth(request), projectId(request), request.body as RegisterInput, meta(request));
  sendSuccess(response, { attachment: result.attachment, upload: result.upload }, result.created ? 201 : 200);
};

export const confirm: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.confirm(getAuth(request), projectId(request), attachmentId(request), meta(request)));
};

export const updatePage: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.updatePage(getAuth(request), projectId(request), attachmentId(request), request.body as UpdatePageInput, meta(request)));
};

export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listForEntity(getAuth(request), projectId(request), request.query as unknown as ListQuery));
};

export const download: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getDownloadUrl(getAuth(request), projectId(request), attachmentId(request)));
};

export const remove: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.remove(getAuth(request), projectId(request), attachmentId(request), meta(request)));
};
