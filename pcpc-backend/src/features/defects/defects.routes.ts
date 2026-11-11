import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './defects.controller.js';
import { createDefectBody, defectParams, linkInstructionBody, listQuery, projectParams, transitionBody, updateDefectBody } from './defects.validation.js';

// The permission for each status move comes from the workflow config, so the
// transition route only needs an authenticated project member here.
export function createDefectsRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/defects';
  const inProject = validateRequest({ params: projectParams });
  const onDefect = validateRequest({ params: defectParams });
  const canView = requirePermission('defect:view', projectIdFromParams);

  router.post(base, authenticate, inProject, requirePermission('defect:create', projectIdFromParams), validateRequest({ body: createDefectBody }), controller.create);
  router.get(base, authenticate, inProject, canView, validateRequest({ query: listQuery }), controller.list);
  router.get(`${base}/:defectId`, authenticate, onDefect, canView, controller.get);
  router.patch(`${base}/:defectId`, authenticate, onDefect, canView, validateRequest({ body: updateDefectBody }), controller.update);
  router.post(`${base}/:defectId/transitions`, authenticate, onDefect, canView, validateRequest({ body: transitionBody }), controller.transition);
  router.post(`${base}/:defectId/instruction-links`, authenticate, onDefect, requirePermission('defect:assign', projectIdFromParams), validateRequest({ body: linkInstructionBody }), controller.linkInstruction);
  router.get(`${base}/:defectId/history`, authenticate, onDefect, canView, controller.history);
  return router;
}
