import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './sim.service.js';
import type { BookQuery, SaveEntriesInput } from './sim.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const projectId = (request: Request): string => String(request.params['projectId']);
const siteVisitId = (request: Request): string => String(request.params['siteVisitId']);

export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listPages(getAuth(request), projectId(request)));
};

export const get: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getPage(getAuth(request), projectId(request), siteVisitId(request)));
};

export const revision: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.pageRevision(projectId(request), siteVisitId(request)));
};

export const save: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.saveEntries(getAuth(request), projectId(request), siteVisitId(request), request.body as SaveEntriesInput, meta(request)), 201);
};

export const pdf: RequestHandler = async (request, response) => {
  const { buffer, filename } = await service.pagePdf(getAuth(request), projectId(request), siteVisitId(request), { scans: request.query['scans'] !== 'false' });
  response.setHeader('Content-Type', 'application/pdf');
  response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  response.setHeader('Cache-Control', 'private, no-store');
  response.send(buffer);
};

export const bookPdf: RequestHandler = async (request, response) => {
  const { buffer, filename } = await service.bookPdf(getAuth(request), projectId(request), request.query as unknown as BookQuery);
  response.setHeader('Content-Type', 'application/pdf');
  response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  response.setHeader('Cache-Control', 'private, no-store');
  response.send(buffer);
};
