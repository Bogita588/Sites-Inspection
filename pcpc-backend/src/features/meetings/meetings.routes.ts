import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './meetings.controller.js';
import {
  actionsQuery,
  createMeetingBody,
  itemBody,
  itemParams,
  itemStatusBody,
  listQuery,
  meetingParams,
  projectParams,
  transitionBody,
  updateMeetingBody,
} from './meetings.validation.js';

// Held/issued/cancelled moves get their permission from meetings.workflow.ts, so the transition
// route only needs a project member who can see the meeting. Action owners may update their own action.
export function createMeetingsRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/meetings';
  const inProject = validateRequest({ params: projectParams });
  const onMeeting = validateRequest({ params: meetingParams });
  const canView = requirePermission('meeting:view', projectIdFromParams);

  router.post(base, authenticate, inProject, requirePermission('meeting:create', projectIdFromParams), validateRequest({ body: createMeetingBody }), controller.create);
  router.get(base, authenticate, inProject, canView, validateRequest({ query: listQuery }), controller.list);
  router.get(`${base}/:meetingId`, authenticate, onMeeting, canView, controller.get);
  router.patch(`${base}/:meetingId`, authenticate, onMeeting, requirePermission('meeting:record', projectIdFromParams), validateRequest({ body: updateMeetingBody }), controller.update);
  router.post(`${base}/:meetingId/transitions`, authenticate, onMeeting, canView, validateRequest({ body: transitionBody }), controller.transition);
  router.post(`${base}/:meetingId/items`, authenticate, onMeeting, requirePermission('meeting:record', projectIdFromParams), validateRequest({ body: itemBody }), controller.addItem);
  router.post(`${base}/:meetingId/items/:itemId/status`, authenticate, validateRequest({ params: itemParams }), canView, validateRequest({ body: itemStatusBody }), controller.setItemStatus);
  router.get('/projects/:projectId/meeting-actions', authenticate, inProject, canView, validateRequest({ query: actionsQuery }), controller.listActions);
  return router;
}
