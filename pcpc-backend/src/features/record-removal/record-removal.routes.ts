import { Router } from 'express';
import type { RequestHandler } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as service from './record-removal.service.js';
import { projectParams, recordParams, removeBody, type RecordKind, type RemoveInput } from './record-removal.validation.js';

const meta = (request: Parameters<RequestHandler>[0]) => ({ requestId: String(request.id ?? 'unknown') });
const ids = (request: Parameters<RequestHandler>[0]) => ({ projectId: String(request.params['projectId']), kind: String(request.params['kind']) as RecordKind, id: String(request.params['recordId']) });

/** Taking an observation or a suggestion off a project, and bringing it back. For those who may edit the project (Project Lead, project manager, ICT administrator). */
export function createRecordRemovalRouter(): Router {
  const router = Router();
  const manager = requirePermission('project:edit', projectIdFromParams);
  const base = '/projects/:projectId';
  router.get(`${base}/removed-records`, authenticate, validateRequest({ params: projectParams }), manager, async (request, response, next) => {
    try {
      sendSuccess(response, await service.listRemovedRecords(String(request.params['projectId'])));
    } catch (error) {
      next(error);
    }
  });
  router.post(`${base}/records/:kind/:recordId/remove`, authenticate, validateRequest({ params: recordParams }), manager, validateRequest({ body: removeBody }), async (request, response, next) => {
    try {
      const { projectId, kind, id } = ids(request);
      sendSuccess(response, await service.removeRecord(getAuth(request), projectId, kind, id, request.body as RemoveInput, meta(request)));
    } catch (error) {
      next(error);
    }
  });
  router.post(`${base}/records/:kind/:recordId/restore`, authenticate, validateRequest({ params: recordParams }), manager, async (request, response, next) => {
    try {
      const { projectId, kind, id } = ids(request);
      sendSuccess(response, await service.restoreRecord(getAuth(request), projectId, kind, id, meta(request)));
    } catch (error) {
      next(error);
    }
  });
  return router;
}
