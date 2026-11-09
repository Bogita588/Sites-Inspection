import { Router } from 'express';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from './authenticate.js';
import { loginBodySchema } from './auth.validation.js';
import * as controller from './auth.controller.js';

export function createAuthRouter(): Router {
  const router = Router();
  // Created per router so each app instance gets its own counter.
  const authLimiter = createRateLimiter({ limit: 30 });

  router.post('/login', authLimiter, validateRequest({ body: loginBodySchema }), controller.login);
  router.post('/refresh', authLimiter, controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', authenticate, controller.me);
  return router;
}
