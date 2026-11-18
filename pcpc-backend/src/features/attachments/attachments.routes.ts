import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import type { RequestHandler } from 'express';
import { can, projectIdFromParams, requirePermission } from '../authorization/index.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import * as controller from './attachments.controller.js';
import { attachmentParams, filesQuery, listQuery, projectParams, registerBody, updatePageBody } from './attachments.validation.js';

/**
 * Who may reach the upload endpoints at all: people with document rights, and the client, who may attach photos to a suggestion only.
 * The service decides, record by record, which of the two applies.
 */
const mayAttach: RequestHandler = async (request, _response, next) => {
  try {
    const projectId = projectIdFromParams(request);
    const userId = request.auth?.userId;
    if (!userId || !((await can(userId, 'document:upload', { projectId })) || (await can(userId, 'suggestion:create', { projectId })))) throw new ForbiddenError();
    next();
  } catch (error) {
    next(error);
  }
};

export function createAttachmentsRouter(): Router {
  const router = Router();
  const base = '/projects/:projectId/attachments';
  const inProject = validateRequest({ params: projectParams });
  const onAttachment = validateRequest({ params: attachmentParams });

  router.post(base, authenticate, inProject, mayAttach, validateRequest({ body: registerBody }), controller.register);
  // Corrects a page of the paper manual: its number, and who signed it.
  router.patch(`${base}/:attachmentId`, authenticate, onAttachment, requirePermission('sim_page:upload', projectIdFromParams), validateRequest({ body: updatePageBody }), controller.updatePage);
  router.post(`${base}/:attachmentId/confirm`, authenticate, onAttachment, mayAttach, controller.confirm);
  // Takes back a file the caller attached, while it has not been handed on.
  router.delete(`${base}/:attachmentId`, authenticate, onAttachment, mayAttach, controller.remove);
  // The Docs folders: every file of the project, grouped by where it came from. Read only; each file follows the rules of its own record.
  router.get('/projects/:projectId/files/folders', authenticate, inProject, requirePermission('document:view', projectIdFromParams), controller.folders);
  router.get('/projects/:projectId/files', authenticate, inProject, requirePermission('document:view', projectIdFromParams), validateRequest({ query: filesQuery }), controller.folderFiles);
  router.get(base, authenticate, inProject, requirePermission('document:view', projectIdFromParams), validateRequest({ query: listQuery }), controller.list);
  router.get(`${base}/:attachmentId/download`, authenticate, onAttachment, requirePermission('document:view', projectIdFromParams), controller.download);
  // The file itself, streamed through the API under a friendly name (the Download button). The storage address is never shown.
  router.get(`${base}/:attachmentId/file`, authenticate, onAttachment, requirePermission('document:view', projectIdFromParams), controller.file);
  return router;
}
