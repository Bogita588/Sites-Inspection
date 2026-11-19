import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './project-phases.controller.js';
import { changePhaseBody, phaseParams } from './project-phases.validation.js';

export function createProjectPhasesRouter(): Router {
  const router = Router();
  const params = validateRequest({ params: phaseParams });
  router.post('/projects/:projectId/phase', authenticate, params, requirePermission('project:update_phase', projectIdFromParams), validateRequest({ body: changePhaseBody }), controller.change);
  router.get('/projects/:projectId/phase-history', authenticate, params, requirePermission('project:view', projectIdFromParams), controller.history);
  return router;
}
