import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './sim.controller.js';
import { pageParams, projectParams, saveEntriesBody } from './sim.validation.js';

// The Site Instruction Manual: one page per site visit. Reading needs sim_page:view; what may be WRITTEN is decided in the
// service (the visit must be open, the person must be on it or be the project manager, and each item needs its own permission).
export function createSimRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/sim';
  router.get(base, authenticate, validateRequest({ params: projectParams }), requirePermission('sim_page:view', projectIdFromParams), controller.list);
  router.get(`${base}/:siteVisitId`, authenticate, validateRequest({ params: pageParams }), requirePermission('sim_page:view', projectIdFromParams), controller.get);
  router.get(`${base}/:siteVisitId/pdf`, authenticate, validateRequest({ params: pageParams }), requirePermission('sim_page:view', projectIdFromParams), controller.pdf);
  router.post(`${base}/:siteVisitId/entries`, authenticate, validateRequest({ params: pageParams }), requirePermission('sim_page:view', projectIdFromParams), validateRequest({ body: saveEntriesBody }), controller.save);
  return router;
}
