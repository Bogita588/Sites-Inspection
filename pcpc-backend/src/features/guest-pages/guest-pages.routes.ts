import { Router } from 'express';
import { createKeyedRateLimiter } from '../../middleware/rate-limit.js';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './guest-pages.controller.js';
import { actionBody, codeBody, createBody, fileBody, fileParams, pageParams, tokenParams, visitParams } from './guest-pages.validation.js';

// The guest's public routes (no sign-in: the token is the key, and a code to their email proves it is them before they may act) and the
// project manager's controls. Whoever may edit the project's details (the project manager, the administrator, the Project Lead) manages pages.
export function createGuestPagesRouter(): Router {
  const router = Router();
  // Counted per guest page, not per visitor address: behind the web app every guest arrives from the same address, so an address limit
  // would be one allowance for all of them. The general limit still guards the address.
  const pageOf = (request: { params: Record<string, unknown> }): string => `guest:${String(request.params['token'] ?? '')}`;
  const publicLimit = createKeyedRateLimiter(pageOf, { windowMs: 60_000, limit: 120 });
  const actLimit = createKeyedRateLimiter(pageOf, { windowMs: 60_000, limit: 120 });
  router.get('/guest/:token', publicLimit, controller.privateResponse, validateRequest({ params: tokenParams }), controller.open);
  router.get('/guest/:token/pdf', publicLimit, controller.privateResponse, validateRequest({ params: tokenParams }), controller.pdf);
  router.post('/guest/:token/code', createKeyedRateLimiter(pageOf, { windowMs: 3_600_000, limit: 30 }), controller.privateResponse, validateRequest({ params: tokenParams }), controller.sendCode);
  router.post('/guest/:token/verify', createKeyedRateLimiter(pageOf, { windowMs: 900_000, limit: 60 }), controller.privateResponse, validateRequest({ params: tokenParams, body: codeBody }), controller.verifyCode);
  router.post('/guest/:token/actions', actLimit, controller.privateResponse, validateRequest({ params: tokenParams, body: actionBody }), controller.act);

  const photoLimit = createKeyedRateLimiter(pageOf, { windowMs: 3_600_000, limit: 150 });
  router.post('/guest/:token/files', photoLimit, controller.privateResponse, validateRequest({ params: tokenParams, body: fileBody }), controller.registerFile);
  router.post('/guest/:token/files/:attachmentId/confirm', photoLimit, controller.privateResponse, validateRequest({ params: fileParams }), controller.confirmFile);

  const canManage = requirePermission('project:edit', projectIdFromParams);
  const visit = '/projects/:projectId/site-visits/:visitId/guest-pages';
  router.post(visit, authenticate, validateRequest({ params: visitParams, body: createBody }), canManage, controller.create);
  router.get(visit, authenticate, validateRequest({ params: visitParams }), canManage, controller.list);
  router.post('/projects/:projectId/guest-pages/:pageId/extend', authenticate, validateRequest({ params: pageParams }), canManage, controller.extend);
  router.post('/projects/:projectId/guest-pages/:pageId/revoke', authenticate, validateRequest({ params: pageParams }), canManage, controller.revoke);
  return router;
}
