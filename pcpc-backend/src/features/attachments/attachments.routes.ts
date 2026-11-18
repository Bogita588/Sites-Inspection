import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './attachments.controller.js';
import { attachmentParams, listQuery, projectParams, registerBody, updatePageBody } from './attachments.validation.js';

export function createAttachmentsRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/attachments';
  const inProject = validateRequest({ params: projectParams });
  const onAttachment = validateRequest({ params: attachmentParams });

  router.post(base, authenticate, inProject, requirePermission('document:upload', projectIdFromParams), validateRequest({ body: registerBody }), controller.register);
  // Corrects a page of the paper manual: its number, and who signed it.
  router.patch(`${base}/:attachmentId`, authenticate, onAttachment, requirePermission('sim_page:upload', projectIdFromParams), validateRequest({ body: updatePageBody }), controller.updatePage);
  router.post(`${base}/:attachmentId/confirm`, authenticate, onAttachment, requirePermission('document:upload', projectIdFromParams), controller.confirm);
  // Takes back a file the caller attached, while it has not been handed on.
  router.delete(`${base}/:attachmentId`, authenticate, onAttachment, requirePermission('document:upload', projectIdFromParams), controller.remove);
  router.get(base, authenticate, inProject, requirePermission('document:view', projectIdFromParams), validateRequest({ query: listQuery }), controller.list);
  router.get(`${base}/:attachmentId/download`, authenticate, onAttachment, requirePermission('document:view', projectIdFromParams), controller.download);
  // The file itself, streamed through the API under a friendly name (the Download button). The storage address is never shown.
  router.get(`${base}/:attachmentId/file`, authenticate, onAttachment, requirePermission('document:view', projectIdFromParams), controller.file);
  return router;
}
