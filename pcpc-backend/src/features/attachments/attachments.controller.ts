import { pipeline } from 'node:stream/promises';
import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './attachments.service.js';
import type { FilesQuery, ListQuery, RegisterInput, TakeDownInput, UpdatePageInput } from './attachments.validation.js';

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

export const folders: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listFolders(getAuth(request), projectId(request)));
};

export const folderFiles: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listFolderFiles(getAuth(request), projectId(request), request.query as unknown as FilesQuery));
};

export const download: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getDownloadUrl(getAuth(request), projectId(request), attachmentId(request)));
};

export const remove: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.remove(getAuth(request), projectId(request), attachmentId(request), meta(request)));
};

export const takeDown: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.takeDown(getAuth(request), projectId(request), attachmentId(request), request.body as TakeDownInput, meta(request)));
};

export const listRemoved: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listRemoved(projectId(request)));
};

export const restore: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.restore(getAuth(request), projectId(request), attachmentId(request), meta(request)));
};

/** Sends the file itself, as a download. */
export const file: RequestHandler = async (request, response) => {
  const opened = await service.openFile(getAuth(request), projectId(request), attachmentId(request));
  const ascii = opened.filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  response.setHeader('Content-Type', opened.mimeType);
  if (opened.sizeBytes > 0) response.setHeader('Content-Length', String(opened.sizeBytes));
  response.setHeader('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(opened.filename)}`);
  response.setHeader('Cache-Control', 'private, no-store');
  await pipeline(opened.stream, response);
};
