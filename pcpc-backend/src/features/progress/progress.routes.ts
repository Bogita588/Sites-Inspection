import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import { projectIdFromParams, requirePermission } from '../authorization/index.js';
import * as controller from './progress.controller.js';
import {
  createExtensionBody,
  createReportBody,
  createRequestBody,
  decideExtensionBody,
  extensionListQuery,
  extensionParams,
  projectParams,
  recommendationBody,
  reportListQuery,
  reportParams,
  sectionBody,
  reportSectionsBody,
  sectionParams,
  requestListQuery,
  requestParams,
  returnBody,
  signOffBody,
  skipRequestBody,
  updateReportBody,
  versionBody,
} from './progress.validation.js';

/**
 * Field reports and extensions of time. Each route says who may reach it; the finer rules (who wrote it, what state it is in,
 * whether it is theirs to see) are in the service.
 */
export function createProgressRouter(): Router {
  const router = Router();
  const project = validateRequest({ params: projectParams });
  const report = validateRequest({ params: reportParams });
  const request = validateRequest({ params: requestParams });
  const extension = validateRequest({ params: extensionParams });
  const where = projectIdFromParams;

  router.get('/projects/:projectId/progress/summary', authenticate, project, requirePermission('progress:view', where), controller.summary);

  router.get('/projects/:projectId/progress/reports', authenticate, project, requirePermission('progress:view', where), validateRequest({ query: reportListQuery }), controller.listReports);
  router.post('/projects/:projectId/progress/reports', authenticate, project, requirePermission('progress:submit', where), validateRequest({ body: createReportBody }), controller.createReport);
  router.get('/projects/:projectId/progress/reports/:reportId', authenticate, report, requirePermission('progress:view', where), controller.getReport);
  router.patch('/projects/:projectId/progress/reports/:reportId', authenticate, report, requirePermission('progress:submit', where), validateRequest({ body: updateReportBody }), controller.updateReport);
  router.get('/projects/:projectId/progress/reports/:reportId/pdf', authenticate, report, requirePermission('progress:view', where), controller.reportPdf);
  router.get('/projects/:projectId/report-template', authenticate, project, requirePermission('progress:view', where), controller.reportTemplate);
  router.put('/projects/:projectId/report-sections', authenticate, project, requirePermission('progress:request', where), validateRequest({ body: reportSectionsBody }), controller.setReportSections);
  router.patch('/projects/:projectId/progress/reports/:reportId/sections/:sectionKey', authenticate, validateRequest({ params: sectionParams }), requirePermission('progress:submit', where), validateRequest({ body: sectionBody }), controller.saveSection);
  router.post('/projects/:projectId/progress/reports/:reportId/submit', authenticate, report, requirePermission('progress:submit', where), validateRequest({ body: versionBody }), controller.submitReport);
  router.post('/projects/:projectId/progress/reports/:reportId/recommendations', authenticate, report, requirePermission('progress:review', where), validateRequest({ body: recommendationBody }), controller.recommend);
  router.post('/projects/:projectId/progress/reports/:reportId/sign-off', authenticate, report, requirePermission('progress:verify', where), validateRequest({ body: signOffBody }), controller.signOff);
  router.post('/projects/:projectId/progress/reports/:reportId/return', authenticate, report, requirePermission('progress:verify', where), validateRequest({ body: returnBody }), controller.returnReport);

  // Requests for reports: the project manager asks; the contractor or clerk of works it is addressed to sends the report or says there is none.
  router.get('/projects/:projectId/progress/requests', authenticate, project, requirePermission('progress:view', where), validateRequest({ query: requestListQuery }), controller.listRequests);
  router.post('/projects/:projectId/progress/requests', authenticate, project, requirePermission('progress:request', where), validateRequest({ body: createRequestBody }), controller.createRequest);
  router.post('/projects/:projectId/progress/requests/:requestId/skip', authenticate, request, requirePermission('progress:submit', where), validateRequest({ body: skipRequestBody }), controller.skipRequest);
  router.post('/projects/:projectId/progress/requests/:requestId/cancel', authenticate, request, requirePermission('progress:request', where), validateRequest({ body: versionBody }), controller.cancelRequest);

  router.get('/projects/:projectId/extensions', authenticate, project, requirePermission('extension:view', where), validateRequest({ query: extensionListQuery }), controller.listExtensions);
  router.post('/projects/:projectId/extensions', authenticate, project, requirePermission('extension:request', where), validateRequest({ body: createExtensionBody }), controller.requestExtension);
  router.post('/projects/:projectId/extensions/:extensionId/withdraw', authenticate, extension, requirePermission('extension:request', where), validateRequest({ body: versionBody }), controller.withdrawExtension);
  router.post('/projects/:projectId/extensions/:extensionId/decision', authenticate, extension, requirePermission('extension:decide', where), validateRequest({ body: decideExtensionBody }), controller.decideExtension);

  return router;
}
