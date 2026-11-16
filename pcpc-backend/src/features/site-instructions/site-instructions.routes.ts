import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './site-instructions.controller.js';
import { amendInstructionBody, createInstructionBody, instructionParams, listQuery, projectParams, responseBody, transitionBody, updateDraftBody } from './site-instructions.validation.js';

// The permission for each status move comes from the workflow config, so the
// transition route only needs an authenticated project member here.
export function createSiteInstructionsRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/instructions';
  const inProject = validateRequest({ params: projectParams });
  const onInstruction = validateRequest({ params: instructionParams });
  const canView = requirePermission('instruction:view', projectIdFromParams);

  router.post(base, authenticate, inProject, requirePermission('instruction:create', projectIdFromParams), validateRequest({ body: createInstructionBody }), controller.create);
  router.get(base, authenticate, inProject, canView, validateRequest({ query: listQuery }), controller.list);
  router.get(`${base}/:instructionId`, authenticate, onInstruction, canView, controller.get);
  router.get(`${base}/:instructionId/pdf`, authenticate, onInstruction, canView, controller.pdf);
  router.patch(`${base}/:instructionId`, authenticate, onInstruction, requirePermission('instruction:create', projectIdFromParams), validateRequest({ body: updateDraftBody }), controller.updateDraft);
  router.post(`${base}/:instructionId/amendments`, authenticate, onInstruction, requirePermission('instruction:amend', projectIdFromParams), validateRequest({ body: amendInstructionBody }), controller.amend);
  router.post(`${base}/:instructionId/transitions`, authenticate, onInstruction, canView, validateRequest({ body: transitionBody }), controller.transition);
  router.post(`${base}/:instructionId/responses`, authenticate, onInstruction, canView, validateRequest({ body: responseBody }), controller.addResponse);
  router.get(`${base}/:instructionId/responses`, authenticate, onInstruction, canView, controller.listResponses);
  router.get(`${base}/:instructionId/history`, authenticate, onInstruction, canView, controller.history);
  return router;
}
