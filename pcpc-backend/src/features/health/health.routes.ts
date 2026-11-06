import { Router } from 'express';
import { healthRepository } from './health.repository.js';
import { createHealthController } from './health.controller.js';
import type { HealthRepository } from './types.js';

export function createHealthRouter(repository: HealthRepository = healthRepository): Router {
  const router = Router();
  const controller = createHealthController(repository);
  router.get('/', controller.liveness);
  router.get('/ready', controller.readiness);
  return router;
}
