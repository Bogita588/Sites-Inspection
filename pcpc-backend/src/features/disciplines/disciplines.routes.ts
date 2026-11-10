import { Router } from 'express';
import { authenticate } from '../auth/index.js';
import * as controller from './disciplines.controller.js';

// Public reference data for any signed-in user. It holds no project information.
export function createDisciplinesRouter(): Router {
  const router = Router();
  router.get('/disciplines', authenticate, controller.list);
  return router;
}
