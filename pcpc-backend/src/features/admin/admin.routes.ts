import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { requirePermission } from '../authorization/index.js';
import * as controller from './admin.controller.js';
import { deliveryParams, emailsQuery } from './admin.validation.js';

/** The administrator's own views. ICT administrators only (settings:view); changing anything needs settings:manage. */
export function createAdminRouter(): Router {
  const router = Router();
  const view = requirePermission('settings:view');
  router.get('/admin/overview', authenticate, view, controller.overview);
  router.get('/admin/projects', authenticate, view, controller.projects);
  router.get('/admin/emails', authenticate, view, validateRequest({ query: emailsQuery }), controller.emails);
  router.post('/admin/emails/:deliveryId/retry', authenticate, requirePermission('settings:manage'), validateRequest({ params: deliveryParams }), controller.retryEmail);
  return router;
}
