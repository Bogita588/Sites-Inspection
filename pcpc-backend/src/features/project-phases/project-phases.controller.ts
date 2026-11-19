import type { Request, RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import * as service from './project-phases.service.js';
import type { ChangePhaseInput } from './project-phases.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const projectId = (request: Request): string => String(request.params['projectId']);

export const change: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.changePhase(getAuth(request), projectId(request), request.body as ChangePhaseInput, meta(request)));
};

export const history: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listHistory(getAuth(request), projectId(request)));
};
