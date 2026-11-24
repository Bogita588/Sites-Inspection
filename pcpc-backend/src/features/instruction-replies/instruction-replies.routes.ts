import { Router } from 'express';
import type { RequestHandler } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as service from './instruction-replies.service.js';
import { decisionBody, instructionParams, replyBody, replyParams, type DecisionInput, type ReplyInput } from './instruction-replies.validation.js';

const meta = (request: Parameters<RequestHandler>[0]) => ({ requestId: String(request.id ?? 'unknown') });
const param = (request: Parameters<RequestHandler>[0], key: string) => String(request.params[key]);

/** The contractor's replies on an acknowledged instruction, and the answers to them. The service decides who may do what. */
export function createInstructionRepliesRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/instructions/:instructionId/replies';
  const canRead = requirePermission('instruction:view', projectIdFromParams);
  router.get(base, authenticate, validateRequest({ params: instructionParams }), canRead, async (request, response, next) => {
    try {
      sendSuccess(response, await service.listReplies(getAuth(request), param(request, 'projectId'), param(request, 'instructionId')));
    } catch (error) {
      next(error);
    }
  });
  router.post(base, authenticate, validateRequest({ params: instructionParams }), canRead, validateRequest({ body: replyBody }), async (request, response, next) => {
    try {
      sendSuccess(response, await service.addReply(getAuth(request), param(request, 'projectId'), param(request, 'instructionId'), request.body as ReplyInput, meta(request)), 201);
    } catch (error) {
      next(error);
    }
  });
  router.post(`${base}/:replyId/decision`, authenticate, validateRequest({ params: replyParams }), canRead, validateRequest({ body: decisionBody }), async (request, response, next) => {
    try {
      sendSuccess(response, await service.decide(getAuth(request), param(request, 'projectId'), param(request, 'instructionId'), param(request, 'replyId'), request.body as DecisionInput, meta(request)));
    } catch (error) {
      next(error);
    }
  });
  return router;
}
