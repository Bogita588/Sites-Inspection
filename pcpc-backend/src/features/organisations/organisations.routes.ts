import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { requirePermission } from '../authorization/index.js';
import * as controller from './organisations.controller.js';
import { createOrganisationBody, listQuery } from './organisations.validation.js';

export function createOrganisationsRouter(): Router {
  const router = Router();
  router.post('/organisations', authenticate, requirePermission('organisation:create'), validateRequest({ body: createOrganisationBody }), controller.create);
  router.get('/organisations', authenticate, requirePermission('user:view'), validateRequest({ query: listQuery }), controller.list);
  return router;
}
