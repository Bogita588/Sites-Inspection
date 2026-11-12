import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './observations.service.js';
import type { CreateObservationInput, ListQuery, UpdateObservationInput } from './observations.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const projectId = (request: Request): string => String(request.params['projectId']);

export const create: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.createObservation(getAuth(request), projectId(request), request.body as CreateObservationInput, meta(request)), 201);
};

export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listObservations(getAuth(request), projectId(request), request.query as unknown as ListQuery));
};

export const get: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getObservation(getAuth(request), projectId(request), String(request.params['observationId'])));
};

export const update: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.updateObservation(getAuth(request), projectId(request), String(request.params['observationId']), request.body as UpdateObservationInput, meta(request)));
};
