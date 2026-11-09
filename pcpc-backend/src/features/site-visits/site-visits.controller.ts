import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './site-visits.service.js';
import type { CancelInput, CompleteInput, CreateSiteVisitInput, DecisionInput, ListQuery } from './site-visits.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const projectId = (request: Request): string => String(request.params['projectId']);
const visitId = (request: Request): string => String(request.params['siteVisitId']);

export const create: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.requestVisit(getAuth(request), projectId(request), request.body as CreateSiteVisitInput, meta(request)), 201);
};

export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listVisits(projectId(request), request.query as unknown as ListQuery));
};

export const get: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getVisit(projectId(request), visitId(request)));
};

export const decide: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.decide(getAuth(request), projectId(request), visitId(request), request.body as DecisionInput, meta(request)));
};

export const complete: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.complete(getAuth(request), projectId(request), visitId(request), request.body as CompleteInput, meta(request)));
};

export const cancel: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.cancel(getAuth(request), projectId(request), visitId(request), request.body as CancelInput, meta(request)));
};
