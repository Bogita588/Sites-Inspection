import { Router } from 'express';
import { csrfGuard } from '../middleware/csrf-guard.js';
import { createAttachmentsRouter } from '../features/attachments/index.js';
import { createAuthRouter } from '../features/auth/index.js';
import { createDefectsRouter } from '../features/defects/index.js';
import { createHealthRouter } from '../features/health/index.js';
import type { HealthRepository } from '../features/health/index.js';
import { createObservationsRouter } from '../features/observations/index.js';
import { createProjectsRouter } from '../features/projects/index.js';
import { createSiteInstructionsRouter } from '../features/site-instructions/index.js';
import { createSiteVisitsRouter } from '../features/site-visits/index.js';

export function createV1Router(healthRepository?: HealthRepository): Router {
  const router = Router();
  router.use(csrfGuard);
  router.use('/health', createHealthRouter(healthRepository));
  router.use('/auth', createAuthRouter());
  router.use(createProjectsRouter());
  router.use(createSiteVisitsRouter());
  router.use(createObservationsRouter());
  router.use(createSiteInstructionsRouter());
  router.use(createDefectsRouter());
  router.use(createAttachmentsRouter());
  return router;
}
