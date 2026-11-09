import { Router } from 'express';
import { csrfGuard } from '../middleware/csrf-guard.js';
import { createAuthRouter } from '../features/auth/index.js';
import { createHealthRouter } from '../features/health/index.js';
import type { HealthRepository } from '../features/health/index.js';

export function createV1Router(healthRepository?: HealthRepository): Router {
  const router = Router();
  router.use(csrfGuard);
  router.use('/health', createHealthRouter(healthRepository));
  router.use('/auth', createAuthRouter());
  return router;
}
