import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './projects.controller.js';
import { addMemberBody, addTeamBody, addOrganisationBody, changeManagerBody, createProjectBody, lookupParams, memberParams, projectParams, updateProjectBody } from './projects.validation.js';

export function createProjectsRouter(): Router {
  const router = Router();
  const params = validateRequest({ params: projectParams });

  router.post('/projects', authenticate, requirePermission('project:create'), validateRequest({ body: createProjectBody }), controller.create);
  router.get('/projects', authenticate, controller.list);
  // From a web address (or an old link made from the project's id) to the project: its id and its current address.
  router.get('/projects/lookup/:key', authenticate, validateRequest({ params: lookupParams }), controller.lookup);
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
    '/projects/:projectId/team',
    authenticate,
    params,
    requirePermission('project:manage_members', projectIdFromParams),
    validateRequest({ body: addTeamBody }),
    controller.addTeam,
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
  // Only an administrator puts someone else in charge of a project.
  router.post(
    '/projects/:projectId/project-manager',
    authenticate,
    params,
    requirePermission('project:change_manager', projectIdFromParams),
    validateRequest({ body: changeManagerBody }),
    controller.changeManager,
  );
  router.get('/projects/:projectId/members', authenticate, params, requirePermission('project:view', projectIdFromParams), controller.listMembers);
  return router;
}
