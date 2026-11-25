import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getVisit } from '../sim-access/index.js';
import * as service from './site-visits.service.js';
import type { AcknowledgeSetInput, CloseInput, ListQuery, OpenPageInput, UpdatePageInput } from './site-visits.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const projectId = (request: Request): string => String(request.params['projectId']);
const visitId = (request: Request): string => String(request.params['siteVisitId']);

export const open: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.openPage(getAuth(request), projectId(request), request.body as OpenPageInput, meta(request)), 201);
};

export const update: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.updatePage(getAuth(request), projectId(request), visitId(request), request.body as UpdatePageInput, meta(request)));
};

export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listVisits(projectId(request), request.query as unknown as ListQuery));
};

export const get: RequestHandler = async (request, response) => {
  sendSuccess(response, await getVisit(projectId(request), visitId(request)));
};

export const start: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.startVisit(getAuth(request), projectId(request), visitId(request), meta(request)));
};

export const cancel: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.cancelVisit(getAuth(request), projectId(request), visitId(request), meta(request)));
};

export const close: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.closePage(getAuth(request), projectId(request), visitId(request), request.body as CloseInput, meta(request)));
};

export const acknowledge: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.acknowledgeSet(getAuth(request), projectId(request), visitId(request), request.body as AcknowledgeSetInput, meta(request)));
};
