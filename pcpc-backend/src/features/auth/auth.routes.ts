import { Router } from 'express';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from './authenticate.js';
import { acceptInviteBodySchema, changePasswordBodySchema, loginBodySchema, resetPasswordBodySchema } from './auth.validation.js';
import * as controller from './auth.controller.js';

export function createAuthRouter(): Router {
  const router = Router();
  // Created per router so each app instance gets its own counter.
  const authLimiter = createRateLimiter({ limit: 30 });

  router.post('/login', authLimiter, validateRequest({ body: loginBodySchema }), controller.login);
  router.post('/refresh', authLimiter, controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', authenticate, controller.me);
  router.post('/accept-invite', authLimiter, validateRequest({ body: acceptInviteBodySchema }), controller.acceptInvite);
  router.post('/reset-password', authLimiter, validateRequest({ body: resetPasswordBodySchema }), controller.resetPassword);
  router.post('/change-password', authenticate, validateRequest({ body: changePasswordBodySchema }), controller.changePassword);
  return router;
}
