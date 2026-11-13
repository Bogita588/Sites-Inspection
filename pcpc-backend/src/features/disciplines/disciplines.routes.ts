import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { requirePermission } from '../authorization/index.js';
import * as controller from './disciplines.controller.js';
import { createDisciplineBody, disciplineParams, updateDisciplineBody } from './disciplines.validation.js';

export function createDisciplinesRouter(): Router {
  const router = Router();
  // Reference data for any signed-in user: the disciplines that are offered. It holds no project information.
  router.get('/disciplines', authenticate, controller.list);
  // The administrator manages the list.
  router.get('/admin/disciplines', authenticate, requirePermission('settings:manage'), controller.listAll);
  router.post('/admin/disciplines', authenticate, requirePermission('settings:manage'), validateRequest({ body: createDisciplineBody }), controller.create);
  router.patch('/admin/disciplines/:disciplineId', authenticate, requirePermission('settings:manage'), validateRequest({ params: disciplineParams }), validateRequest({ body: updateDisciplineBody }), controller.update);
  return router;
}
