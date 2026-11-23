import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import * as controller from './alerts.controller.js';
import { preferencesBody } from './alerts.validation.js';

// Anyone signed in sets how they are told, which alerts they do not want, and when to be left alone.
export function createAlertsRouter(): Router {
  const router = Router();
  router.get('/me/alert-preferences', authenticate, controller.get);
  router.put('/me/alert-preferences', authenticate, validateRequest({ body: preferencesBody }), controller.save);
  return router;
}
