import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './projects.controller.js';
import { addMemberBody, addOrganisationBody, createProjectBody, memberParams, projectParams, updateProjectBody } from './projects.validation.js';

export function createProjectsRouter(): Router {
  const router = Router();
  const params = validateRequest({ params: projectParams });

  router.post('/projects', authenticate, requirePermission('project:create'), validateRequest({ body: createProjectBody }), controller.create);
  router.get('/projects', authenticate, controller.list);
  router.get('/projects/:projectId', authenticate, params, requirePermission('project:view', projectIdFromParams), controller.get);
  router.patch('/projects/:projectId', authenticate, params, requirePermission('project:edit', projectIdFromParams), validateRequest({ body: updateProjectBody }), controller.update);
  router.post(
    '/projects/:projectId/organisations',
    authenticate,
    params,
    requirePermission('project:manage_members', projectIdFromParams),
    validateRequest({ body: addOrganisationBody }),
    controller.addOrganisation,
  );
  router.post(
    '/projects/:projectId/members',
    authenticate,
    params,
    requirePermission('project:manage_members', projectIdFromParams),
    validateRequest({ body: addMemberBody }),
    controller.addMember,
  );
  router.post(
    '/projects/:projectId/members/:memberId/end',
    authenticate,
    validateRequest({ params: memberParams }),
    requirePermission('project:manage_members', projectIdFromParams),
    controller.endMember,
  );
  router.get('/projects/:projectId/members', authenticate, params, requirePermission('project:view', projectIdFromParams), controller.listMembers);
  return router;
}
