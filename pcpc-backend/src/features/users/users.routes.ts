import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { requirePermission } from '../authorization/index.js';
import * as controller from './users.controller.js';
import { createUserBody, listQuery, statusBody, systemRoleParams, updateUserBody, userParams } from './users.validation.js';

export function createUsersRouter(): Router {
  const router = Router();
  const manage = requirePermission('user:manage');
  const view = requirePermission('user:view');
  const onUser = validateRequest({ params: userParams });

  router.post('/users', authenticate, manage, validateRequest({ body: createUserBody }), controller.create);
  router.get('/users', authenticate, view, validateRequest({ query: listQuery }), controller.list);
  router.get('/users/:userId', authenticate, onUser, view, controller.get);
  router.patch('/users/:userId', authenticate, onUser, manage, validateRequest({ body: updateUserBody }), controller.update);
  router.post('/users/:userId/resend-invite', authenticate, onUser, manage, controller.resendInvite);
  router.put('/users/:userId/system-roles/:roleKey', authenticate, manage, validateRequest({ params: systemRoleParams }), controller.grantRole);
  router.delete('/users/:userId/system-roles/:roleKey', authenticate, manage, validateRequest({ params: systemRoleParams }), controller.revokeRole);
  router.patch('/users/:userId/status', authenticate, onUser, manage, validateRequest({ body: statusBody }), controller.setStatus);
  router.post('/users/:userId/password-reset', authenticate, onUser, manage, controller.resetPassword);
  return router;
}
