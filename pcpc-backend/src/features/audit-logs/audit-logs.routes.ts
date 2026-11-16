import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { requirePermission } from '../authorization/index.js';
import * as controller from './audit-logs.controller.js';
import { searchQuery } from './audit-logs.validation.js';

/** The audit trail, read-only, for the people who hold audit:view (ICT administrators and the main consultant). */
export function createAuditLogsRouter(): Router {
  const router = Router();
  const view = requirePermission('audit:view');
  router.get('/audit-logs', authenticate, view, validateRequest({ query: searchQuery }), controller.search);
  router.get('/audit-logs/facets', authenticate, view, controller.facets);
  return router;
}
