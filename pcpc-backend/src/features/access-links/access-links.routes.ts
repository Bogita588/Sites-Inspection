import { Router } from 'express';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './access-links.controller.js';
import { registerAttachmentBody } from '../attachments/index.js';
import { actionBody, attachmentParams, codeBody, contactLinkParams, instructionLinkParams, tokenParams } from './access-links.validation.js';

// The two public routes (no sign-in: the token is the key) and the project manager's controls. Whoever may edit the project's details
// (the project manager, the ICT administrator and the Project Lead) may see, withdraw and renew links.
export function createAccessLinksRouter(): Router {
  const router = Router();
  // Behind the hosting set-up every visitor shares a few addresses, so these limits only stop a flood; what stops guessing is per link
  // (a token cannot be guessed, a code locks after five tries, three codes an hour, one renewal request a day).
  const publicLimit = createRateLimiter({ windowMs: 60_000, limit: 120 });
  router.get('/links/:token', publicLimit, controller.privateResponse, validateRequest({ params: tokenParams }), controller.open);
  router.get('/links/:token/pdf', publicLimit, validateRequest({ params: tokenParams }), controller.pdf);
  router.post('/links/:token/request-new', createRateLimiter({ windowMs: 3_600_000, limit: 100 }), controller.privateResponse, validateRequest({ params: tokenParams }), controller.requestNew);

  // Acting through a link: a code to the person's email first, then a pass that lasts an hour. The pass travels in a header, never a cookie.
  const actLimit = createRateLimiter({ windowMs: 60_000, limit: 120 });
  router.post('/links/:token/code', createRateLimiter({ windowMs: 3_600_000, limit: 200 }), controller.privateResponse, validateRequest({ params: tokenParams }), controller.sendCode);
  router.post('/links/:token/verify', createRateLimiter({ windowMs: 900_000, limit: 200 }), controller.privateResponse, validateRequest({ params: tokenParams, body: codeBody }), controller.verifyCode);
  router.post('/links/:token/actions', actLimit, controller.privateResponse, validateRequest({ params: tokenParams, body: actionBody }), controller.act);
  router.post('/links/:token/files', actLimit, controller.privateResponse, validateRequest({ params: tokenParams, body: registerAttachmentBody }), controller.registerFile);
  router.post('/links/:token/files/:attachmentId/confirm', actLimit, controller.privateResponse, validateRequest({ params: attachmentParams }), controller.confirmFile);

  const base = '/projects/:projectId/instructions/:instructionId/links';
  const canManage = requirePermission('project:edit', projectIdFromParams);
  router.get(base, authenticate, validateRequest({ params: instructionLinkParams }), canManage, controller.list);
  router.post(`${base}/:userId/revoke`, authenticate, validateRequest({ params: contactLinkParams }), canManage, controller.revoke);
  router.post(`${base}/:userId/renew`, authenticate, validateRequest({ params: contactLinkParams }), canManage, controller.renew);
  return router;
}
