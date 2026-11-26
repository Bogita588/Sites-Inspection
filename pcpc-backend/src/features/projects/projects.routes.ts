import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './projects.controller.js';
import { addSitePersonBody, addMemberBody, addTeamBody, addOrganisationBody, changeManagerBody, createProjectBody, lookupParams, memberParams, alertSwitchBody, emailSwitchBody, emailDeliveryBody, projectParams, updateProjectBody } from './projects.validation.js';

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
  // Registers a contractor, client or beneficiary representative on site: the PM, the Project Lead and the clerk of works (contractor only).
  router.post(
    '/projects/:projectId/site-people',
    authenticate,
    params,
    requirePermission('project:add_site_person', projectIdFromParams),
    validateRequest({ body: addSitePersonBody }),
    controller.addSitePerson,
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
  router.post(
    '/projects/:projectId/members/:memberId/invitation',
    authenticate,
    validateRequest({ params: memberParams }),
    requirePermission('project:add_site_person', projectIdFromParams),
    controller.renewSitePersonInvite,
  );
  router.patch(
    '/projects/:projectId/members/:memberId/email-delivery',
    authenticate,
    validateRequest({ params: memberParams, body: emailDeliveryBody }),
    requirePermission('project:manage_members', projectIdFromParams),
    controller.setEmailDelivery,
  );
  router.patch(
    '/projects/:projectId/email-switches',
    authenticate,
    validateRequest({ params: projectParams, body: emailSwitchBody }),
    requirePermission('project:manage_members', projectIdFromParams),
    controller.setEmailSwitches,
  );
  router.patch(
    '/projects/:projectId/alerts',
    authenticate,
    validateRequest({ params: projectParams, body: alertSwitchBody }),
    requirePermission('project:manage_members', projectIdFromParams),
    controller.setAlertSwitch,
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
