import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { requirePermission } from '../authorization/index.js';
import * as controller from './organisations.controller.js';
import { createOrganisationBody, listQuery, logoBody, organisationParams, updateOrganisationBody } from './organisations.validation.js';

export function createOrganisationsRouter(): Router {
  const router = Router();
  router.post('/organisations', authenticate, requirePermission('organisation:create'), validateRequest({ body: createOrganisationBody }), controller.create);
  router.get('/organisations', authenticate, requirePermission('user:view'), validateRequest({ query: listQuery }), controller.list);
  router.patch('/organisations/:organisationId', authenticate, validateRequest({ params: organisationParams }), requirePermission('organisation:edit'), validateRequest({ body: updateOrganisationBody }), controller.update);
  const onOrganisation = validateRequest({ params: organisationParams });
  router.put('/organisations/:organisationId/logo', authenticate, onOrganisation, requirePermission('organisation:edit'), validateRequest({ body: logoBody }), controller.setLogo);
  router.delete('/organisations/:organisationId/logo', authenticate, onOrganisation, requirePermission('organisation:edit'), controller.clearLogo);
  router.get('/organisations/:organisationId/logo', authenticate, onOrganisation, requirePermission('user:view'), controller.logo);
  return router;
}
