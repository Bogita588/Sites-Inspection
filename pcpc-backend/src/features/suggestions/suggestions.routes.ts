import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './suggestions.controller.js';
import { assignBody, createSuggestionBody, decisionBody, listQuery, projectParams, suggestionParams } from './suggestions.validation.js';

export function createSuggestionsRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/suggestions';

  router.post(base, authenticate, validateRequest({ params: projectParams }), requirePermission('suggestion:create', projectIdFromParams), validateRequest({ body: createSuggestionBody }), controller.create);
  router.get(base, authenticate, validateRequest({ params: projectParams }), requirePermission('suggestion:view', projectIdFromParams), validateRequest({ query: listQuery }), controller.list);
  router.get(`${base}/:suggestionId`, authenticate, validateRequest({ params: suggestionParams }), requirePermission('suggestion:view', projectIdFromParams), controller.get);
  router.post(`${base}/:suggestionId/decision`, authenticate, validateRequest({ params: suggestionParams }), requirePermission('suggestion:decide', projectIdFromParams), validateRequest({ body: decisionBody }), controller.decide);
  router.post(`${base}/:suggestionId/writer`, authenticate, validateRequest({ params: suggestionParams }), requirePermission('suggestion:decide', projectIdFromParams), validateRequest({ body: assignBody }), controller.assignWriter);
  return router;
}
