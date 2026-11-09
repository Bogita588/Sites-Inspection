import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './documents.controller.js';
import { addRevisionBody, createDocumentBody, decisionBody, documentParams, listQuery, projectParams, revisionParams } from './documents.validation.js';

// Files are uploaded through the attachments endpoints with entityType "document_revision".
// Who may approve comes from documents.workflow.ts, so the decision route only needs a project member.
export function createDocumentsRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/documents';
  const inProject = validateRequest({ params: projectParams });
  const onDocument = validateRequest({ params: documentParams });
  const canView = requirePermission('document:view', projectIdFromParams);
  const canUpload = requirePermission('document:upload', projectIdFromParams);

  router.post(base, authenticate, inProject, canUpload, validateRequest({ body: createDocumentBody }), controller.create);
  router.get(base, authenticate, inProject, canView, validateRequest({ query: listQuery }), controller.list);
  router.get(`${base}/:documentId`, authenticate, onDocument, canView, controller.get);
  router.post(`${base}/:documentId/revisions`, authenticate, onDocument, canUpload, validateRequest({ body: addRevisionBody }), controller.addRevision);
  router.post(`${base}/:documentId/revisions/:revisionId/decision`, authenticate, validateRequest({ params: revisionParams }), canView, validateRequest({ body: decisionBody }), controller.decide);
  return router;
}
