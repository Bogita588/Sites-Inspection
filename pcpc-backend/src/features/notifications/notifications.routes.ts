import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import * as controller from './notifications.controller.js';
import { inboxQuery, notificationParams } from './notifications.validation.js';

// A person's own inbox. Every query is scoped to the signed-in user, so there is no project permission to check.
export function createNotificationsRouter(): Router {
  const router = Router();
  router.get('/me/notifications', authenticate, validateRequest({ query: inboxQuery }), controller.inbox);
  router.post('/me/notifications/read-all', authenticate, controller.markAllRead);
  router.post('/me/notifications/:notificationId/read', authenticate, validateRequest({ params: notificationParams }), controller.markRead);
  return router;
}
