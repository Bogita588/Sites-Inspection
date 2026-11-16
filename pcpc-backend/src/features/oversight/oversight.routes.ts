import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import * as controller from './oversight.controller.js';
import { summaryQuery } from './oversight.validation.js';

export function createOversightRouter(): Router {
  const router = Router();
  // Across projects, so there is no project in the path: the service limits it to the projects the person may oversee.
  router.get('/oversight/summary', authenticate, validateRequest({ query: summaryQuery }), controller.summary);
  return router;
}
