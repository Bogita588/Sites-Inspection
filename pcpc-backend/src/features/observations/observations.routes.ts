import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './observations.controller.js';
import { createObservationBody, listQuery, observationParams, projectParams, updateObservationBody } from './observations.validation.js';

export function createObservationsRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/observations';

  router.post(base, authenticate, validateRequest({ params: projectParams }), requirePermission('observation:create', projectIdFromParams), validateRequest({ body: createObservationBody }), controller.create);
  router.get(base, authenticate, validateRequest({ params: projectParams }), requirePermission('site_visit:view', projectIdFromParams), validateRequest({ query: listQuery }), controller.list);
  router.get(`${base}/:observationId`, authenticate, validateRequest({ params: observationParams }), requirePermission('site_visit:view', projectIdFromParams), controller.get);
  router.patch(`${base}/:observationId`, authenticate, validateRequest({ params: observationParams }), requirePermission('site_visit:view', projectIdFromParams), validateRequest({ body: updateObservationBody }), controller.update);
  return router;
}
