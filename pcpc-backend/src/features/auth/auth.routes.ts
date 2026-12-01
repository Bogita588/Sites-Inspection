import { Router } from 'express';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from './authenticate.js';
import { acceptInviteBodySchema, changePasswordBodySchema, forgotPasswordBodySchema, loginBodySchema, resetPasswordBodySchema } from './auth.validation.js';
import * as controller from './auth.controller.js';

export function createAuthRouter(): Router {
  const router = Router();
  // Created per router so each app instance gets its own counter.
  //
  // Sign-in style endpoints are guessable, so they get a tight budget, and only FAILED attempts
  // count (a person who keeps signing in correctly is never locked out by their own logins).
  const credentialLimiter = createRateLimiter({ limit: 30, skipSuccessfulRequests: true });
  // The browser calls /refresh whenever it finds nobody signed in (every visit to the sign-in page).
  // Those calls fail by design, so they must never use up the budget that protects sign-in. Refresh
  // tokens are 256-bit random values and cannot be guessed, so only successful refreshes are counted.
  const refreshLimiter = createRateLimiter({ limit: 120, skipFailedRequests: true });
  // The reply is always the same ("if that address exists, we've sent a link"), so there is no "failed attempt" to skip: every call
  // counts, which is also what keeps this endpoint from being used to mail-bomb one address or scan many.
  const forgotPasswordLimiter = createRateLimiter({ limit: 10 });

  router.post('/login', credentialLimiter, validateRequest({ body: loginBodySchema }), controller.login);
  router.post('/refresh', refreshLimiter, controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', authenticate, controller.me);
  router.post('/accept-invite', credentialLimiter, validateRequest({ body: acceptInviteBodySchema }), controller.acceptInvite);
  router.post('/forgot-password', forgotPasswordLimiter, validateRequest({ body: forgotPasswordBodySchema }), controller.forgotPassword);
  router.post('/reset-password', credentialLimiter, validateRequest({ body: resetPasswordBodySchema }), controller.resetPassword);
  router.post('/change-password', authenticate, validateRequest({ body: changePasswordBodySchema }), controller.changePassword);
  return router;
}
