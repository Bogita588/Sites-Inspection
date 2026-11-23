import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './instruction-records.controller.js';
import { recordBody, recordParams } from './instruction-records.validation.js';

// Whoever may issue instructions may write down what a contractor told them.
export function createInstructionRecordsRouter(): Router {
  const router = Router();
  router.post(
    '/projects/:projectId/instructions/:instructionId/record-for-contractor',
    authenticate,
    validateRequest({ params: recordParams, body: recordBody }),
    requirePermission('instruction:issue', projectIdFromParams),
    controller.record,
  );
  return router;
}
