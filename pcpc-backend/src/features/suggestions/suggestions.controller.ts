import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './suggestions.service.js';
import type { AssignInput, CreateSuggestionInput, DecisionInput, ListQuery } from './suggestions.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const projectId = (request: Request): string => String(request.params['projectId']);
const suggestionId = (request: Request): string => String(request.params['suggestionId']);

export const create: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.createSuggestion(getAuth(request), projectId(request), request.body as CreateSuggestionInput, meta(request)), 201);
};

export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listSuggestions(getAuth(request), projectId(request), request.query as unknown as ListQuery));
};

export const get: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getSuggestion(getAuth(request), projectId(request), suggestionId(request)));
};

export const decide: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.decideSuggestion(getAuth(request), projectId(request), suggestionId(request), request.body as DecisionInput, meta(request)));
};

export const assignWriter: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.assignWriter(getAuth(request), projectId(request), suggestionId(request), request.body as AssignInput, meta(request)));
};
