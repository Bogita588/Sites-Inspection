import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './site-visits.controller.js';
import {
  cancelBody,
  completeBody,
  createSiteVisitBody,
  decisionBody,
  listQuery,
  projectParams,
  siteVisitParams,
} from './site-visits.validation.js';

// Decision, completion and cancellation permissions come from the workflow config,
// so those routes only require an authenticated project member here.
export function createSiteVisitsRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/site-visits';
  const inProject = validateRequest({ params: projectParams });
  const onVisit = validateRequest({ params: siteVisitParams });

  // Whether the caller may request THIS kind of visit (ordinary or emergency) is decided in the service.
  router.post(base, authenticate, inProject, requirePermission('site_visit:view', projectIdFromParams), validateRequest({ body: createSiteVisitBody }), controller.create);
  router.get(base, authenticate, inProject, requirePermission('site_visit:view', projectIdFromParams), validateRequest({ query: listQuery }), controller.list);
  router.get(`${base}/:siteVisitId`, authenticate, onVisit, requirePermission('site_visit:view', projectIdFromParams), controller.get);
  router.post(`${base}/:siteVisitId/decision`, authenticate, onVisit, requirePermission('site_visit:view', projectIdFromParams), validateRequest({ body: decisionBody }), controller.decide);
  router.post(`${base}/:siteVisitId/complete`, authenticate, onVisit, requirePermission('site_visit:view', projectIdFromParams), validateRequest({ body: completeBody }), controller.complete);
  router.post(`${base}/:siteVisitId/cancel`, authenticate, onVisit, requirePermission('site_visit:view', projectIdFromParams), validateRequest({ body: cancelBody }), controller.cancel);
  return router;
}
