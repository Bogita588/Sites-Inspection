import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { requirePermission } from '../authorization/index.js';
import * as controller from './settings.controller.js';
import { updateAlertsBody } from './settings.alerts.js';
import { updateEmailBody, updateEmailSenderBody } from './settings.validation.js';

export function createSettingsRouter(): Router {
  const router = Router();
  router.get('/settings', authenticate, requirePermission('settings:view'), controller.get);
  router.patch('/settings/email', authenticate, requirePermission('settings:manage'), validateRequest({ body: updateEmailBody }), controller.updateEmail);
  router.patch('/settings/email-sender', authenticate, requirePermission('settings:manage'), validateRequest({ body: updateEmailSenderBody }), controller.updateEmailSender);
  router.get('/settings/alerts', authenticate, requirePermission('settings:view'), controller.getAlerts);
  router.patch('/settings/alerts', authenticate, requirePermission('settings:manage'), validateRequest({ body: updateAlertsBody }), controller.updateAlerts);
  router.post('/settings/alerts/reset', authenticate, requirePermission('settings:manage'), controller.resetAlerts);
  router.post('/settings/test-email', authenticate, requirePermission('settings:manage'), controller.testEmail);
  return router;
}
