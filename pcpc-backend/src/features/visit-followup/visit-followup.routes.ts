import { Router } from 'express';
import type { RequestHandler } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as service from './visit-followup.service.js';
import { lineParams, saveLineBody, visitParams, type SaveLineInput } from './visit-followup.validation.js';

const meta = (request: Parameters<RequestHandler>[0]) => ({ requestId: String(request.id ?? 'unknown') });
const param = (request: Parameters<RequestHandler>[0], key: string) => String(request.params[key]);

/** The follow-up form of an inspection. Anyone who may read instructions reads it; the service decides who may fill it. */
export function createVisitFollowupRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/site-visits/:siteVisitId/followup';
  const canRead = requirePermission('instruction:view', projectIdFromParams);
  router.get(base, authenticate, validateRequest({ params: visitParams }), canRead, async (request, response, next) => {
    try {
      sendSuccess(response, await service.getFollowup(getAuth(request), param(request, 'projectId'), param(request, 'siteVisitId')));
    } catch (error) {
      next(error);
    }
  });
  router.put(`${base}/:instructionId`, authenticate, validateRequest({ params: lineParams }), canRead, validateRequest({ body: saveLineBody }), async (request, response, next) => {
    try {
      sendSuccess(response, await service.saveLine(getAuth(request), param(request, 'projectId'), param(request, 'siteVisitId'), param(request, 'instructionId'), request.body as SaveLineInput, meta(request)));
    } catch (error) {
      next(error);
    }
  });
  return router;
}
