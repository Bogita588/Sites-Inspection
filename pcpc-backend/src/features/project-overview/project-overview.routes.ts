import { Router } from 'express';
import { z } from 'zod';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './project-overview.controller.js';

const params = z.object({ projectId: z.uuid() }).strict();

export function createProjectOverviewRouter(): Router {
  const router = Router();
  // Anyone on the project may open it; each part of the answer is limited to what that person may see.
  router.get('/projects/:projectId/overview', authenticate, validateRequest({ params }), requirePermission('project:view', projectIdFromParams), controller.overview);
  return router;
}
