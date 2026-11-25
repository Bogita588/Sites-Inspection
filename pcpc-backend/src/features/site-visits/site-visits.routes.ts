import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './site-visits.controller.js';
import { acknowledgeSetBody, closeBody, listQuery, openPageBody, projectParams, siteVisitParams, updatePageBody } from './site-visits.validation.js';

export function createSiteVisitsRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/site-visits';
  const inProject = validateRequest({ params: projectParams });
  const onVisit = validateRequest({ params: siteVisitParams });

  // Anyone on the project except the client opens an inspection. The project manager and the consultants close one.
  router.post(base, authenticate, inProject, requirePermission('sim_page:open', projectIdFromParams), validateRequest({ body: openPageBody }), controller.open);
  router.get(base, authenticate, inProject, requirePermission('site_visit:view', projectIdFromParams), validateRequest({ query: listQuery }), controller.list);
  router.get(`${base}/:siteVisitId`, authenticate, onVisit, requirePermission('site_visit:view', projectIdFromParams), controller.get);
  // Ticks what the page is (site report, site instructions, site incident): for those who write on it, while it is open.
  router.patch(`${base}/:siteVisitId`, authenticate, onVisit, requirePermission('observation:create', projectIdFromParams), validateRequest({ body: updatePageBody }), controller.update);
  router.post(`${base}/:siteVisitId/close`, authenticate, onVisit, requirePermission('sim_page:close', projectIdFromParams), validateRequest({ body: closeBody }), controller.close);
  // A planned inspection is started on site by anyone who may open one, or cancelled. The service checks the permission.
  router.post(`${base}/:siteVisitId/start`, authenticate, onVisit, requirePermission('site_visit:view', projectIdFromParams), controller.start);
  router.post(`${base}/:siteVisitId/cancel`, authenticate, onVisit, requirePermission('site_visit:view', projectIdFromParams), controller.cancel);
  // The contractor acknowledges the inspection's whole set at once (or PLENG writes it down for them). The service decides who may.
  router.post(`${base}/:siteVisitId/acknowledge`, authenticate, onVisit, requirePermission('site_visit:view', projectIdFromParams), validateRequest({ body: acknowledgeSetBody }), controller.acknowledge);
  return router;
}
