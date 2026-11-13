import type { Request, RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import * as service from './disciplines.service.js';
import type { CreateDisciplineInput, UpdateDisciplineInput } from './disciplines.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });

export const list: RequestHandler = async (_request, response) => {
  sendSuccess(response, await service.listDisciplines());
};

export const listAll: RequestHandler = async (_request, response) => {
  sendSuccess(response, await service.listAllDisciplines());
};

export const create: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.createDiscipline(getAuth(request), request.body as CreateDisciplineInput, meta(request)), 201);
};

export const update: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.updateDiscipline(getAuth(request), String(request.params['disciplineId']), request.body as UpdateDisciplineInput, meta(request)));
};
