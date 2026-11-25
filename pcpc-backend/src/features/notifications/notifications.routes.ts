import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import * as controller from './notifications.controller.js';
import { emailPreferencesBody, inboxQuery, notificationParams, preferenceBody, preferenceParams } from './notifications.validation.js';

// A person's own inbox. Every query is scoped to the signed-in user, so there is no project permission to check.
export function createNotificationsRouter(): Router {
  const router = Router();
  router.get('/me/notifications', authenticate, validateRequest({ query: inboxQuery }), controller.inbox);
  router.post('/me/notifications/read-all', authenticate, controller.markAllRead);
  router.post('/me/notifications/:notificationId/read', authenticate, validateRequest({ params: notificationParams }), controller.markRead);
  // What the person wants by email. Their own settings, so no project permission either.
  router.get('/me/notification-preferences', authenticate, controller.preferences);
  router.put('/me/notification-preferences/:category', authenticate, validateRequest({ params: preferenceParams, body: preferenceBody }), controller.setPreference);
  router.get('/me/email-preferences', authenticate, controller.emailPreferences);
  router.put('/me/email-preferences', authenticate, validateRequest({ body: emailPreferencesBody }), controller.setEmailPreferences);
  return router;
}
