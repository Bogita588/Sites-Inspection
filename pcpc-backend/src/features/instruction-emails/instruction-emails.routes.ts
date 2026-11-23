import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './instruction-emails.controller.js';
import { emailParams, instructionParams, prepareBody } from './instruction-emails.validation.js';

// Whoever may issue instructions prepares, confirms and sends the email about them.
export function createInstructionEmailsRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/instructions/:instructionId/emails';
  const canIssue = requirePermission('instruction:issue', projectIdFromParams);
  const onInstruction = validateRequest({ params: instructionParams });
  const onEmail = validateRequest({ params: emailParams });
  router.post(base, authenticate, onInstruction, canIssue, validateRequest({ body: prepareBody }), controller.prepare);
  router.get(base, authenticate, onInstruction, canIssue, controller.status);
  router.post(`${base}/:emailId/opened`, authenticate, onEmail, canIssue, controller.opened);
  router.post(`${base}/:emailId/confirm`, authenticate, onEmail, canIssue, controller.confirm);
  router.post(`${base}/:emailId/send`, authenticate, onEmail, canIssue, controller.send);
  return router;
}
