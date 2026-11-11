import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './defects.service.js';
import type { CreateDefectInput, LinkInstructionInput, ListQuery, TransitionInput, UpdateDefectInput } from './defects.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const projectId = (request: Request): string => String(request.params['projectId']);
const defectId = (request: Request): string => String(request.params['defectId']);

export const create: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.createDefect(getAuth(request), projectId(request), request.body as CreateDefectInput, meta(request)), 201);
};

export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listDefects(getAuth(request), projectId(request), request.query as unknown as ListQuery));
};

export const get: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getDefect(getAuth(request), projectId(request), defectId(request)));
};

export const transition: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.transition(getAuth(request), projectId(request), defectId(request), request.body as TransitionInput, meta(request)));
};

export const linkInstruction: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.linkInstruction(getAuth(request), projectId(request), defectId(request), request.body as LinkInstructionInput, meta(request)), 201);
};

export const history: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getHistory(getAuth(request), projectId(request), defectId(request)));
};

export const update: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.updateDefect(getAuth(request), projectId(request), defectId(request), request.body as UpdateDefectInput, meta(request)));
};
