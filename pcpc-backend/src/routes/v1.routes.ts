import { Router } from 'express';
import { createHealthRouter } from '../features/health/index.js';
import type { HealthRepository } from '../features/health/index.js';

export function createV1Router(healthRepository?: HealthRepository): Router {
  const router = Router();
  router.use('/health', createHealthRouter(healthRepository));
  return router;
}
