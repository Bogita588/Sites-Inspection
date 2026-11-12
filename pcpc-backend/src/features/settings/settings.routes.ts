import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { requirePermission } from '../authorization/index.js';
import * as controller from './settings.controller.js';
import { updateEmailBody } from './settings.validation.js';

export function createSettingsRouter(): Router {
  const router = Router();
  router.get('/settings', authenticate, requirePermission('settings:view'), controller.get);
  router.patch('/settings/email', authenticate, requirePermission('settings:manage'), validateRequest({ body: updateEmailBody }), controller.updateEmail);
  return router;
}
