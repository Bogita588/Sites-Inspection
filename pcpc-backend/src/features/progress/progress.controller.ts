import type { Request, RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import * as service from './progress.service.js';
import type {
  CreateExtensionInput,
  CreateReportInput,
  CreateRequestInput,
  DecideExtensionInput,
  ExtensionListQuery,
  RecommendationInput,
  ReportListQuery,
  RequestListQuery,
  ReportSectionsInput, SectionInput,
  SignOffInput,
  SkipRequestInput,
  UpdateReportInput,
} from './progress.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const projectId = (request: Request): string => String(request.params['projectId']);
const reportId = (request: Request): string => String(request.params['reportId']);
const requestIdOf = (request: Request): string => String(request.params['requestId']);
const extensionId = (request: Request): string => String(request.params['extensionId']);
const version = (request: Request): number => (request.body as { expectedVersion: number }).expectedVersion;

export const summary: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.summary(getAuth(request), projectId(request)));
};

export const listReports: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listReports(getAuth(request), projectId(request), request.query as unknown as ReportListQuery));
};

export const createReport: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.createReport(getAuth(request), projectId(request), request.body as CreateReportInput, meta(request)), 201);
};

export const getReport: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getReport(getAuth(request), projectId(request), reportId(request)));
};

export const updateReport: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.updateReport(getAuth(request), projectId(request), reportId(request), request.body as UpdateReportInput, meta(request)));
};

export const reportTemplate: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.reportTemplate(projectId(request)));
};

export const setReportSections: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.setReportSections(getAuth(request), projectId(request), (request.body as ReportSectionsInput).sections, meta(request)));
};

export const saveSection: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.saveSection(getAuth(request), projectId(request), reportId(request), String(request.params['sectionKey']), request.body as SectionInput, meta(request)));
};

export const submitReport: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.submitReport(getAuth(request), projectId(request), reportId(request), version(request), meta(request)));
};

export const recommend: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.recommend(getAuth(request), projectId(request), reportId(request), request.body as RecommendationInput, meta(request)), 201);
};

export const signOff: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.signOff(getAuth(request), projectId(request), reportId(request), request.body as SignOffInput, meta(request)));
};

export const returnReport: RequestHandler = async (request, response) => {
  const body = request.body as { expectedVersion: number; reason: string };
  sendSuccess(response, await service.returnReport(getAuth(request), projectId(request), reportId(request), body.expectedVersion, body.reason, meta(request)));
};

export const listExtensions: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listExtensions(getAuth(request), projectId(request), request.query as unknown as ExtensionListQuery));
};

export const requestExtension: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.requestExtension(getAuth(request), projectId(request), request.body as CreateExtensionInput, meta(request)), 201);
};

export const withdrawExtension: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.withdrawExtension(getAuth(request), projectId(request), extensionId(request), version(request), meta(request)));
};

export const decideExtension: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.decideExtension(getAuth(request), projectId(request), extensionId(request), request.body as DecideExtensionInput, meta(request)));
};

export const listRequests: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listRequests(getAuth(request), projectId(request), request.query as unknown as RequestListQuery));
};
export const createRequest: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.createRequest(getAuth(request), projectId(request), request.body as CreateRequestInput, meta(request)), 201);
};
export const skipRequest: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.skipRequest(getAuth(request), projectId(request), requestIdOf(request), request.body as SkipRequestInput, meta(request)));
};
export const cancelRequest: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.cancelRequest(getAuth(request), projectId(request), requestIdOf(request), version(request), meta(request)));
};

export const reportPdf: RequestHandler = async (request, response) => {
  const { buffer, filename } = await service.reportPdf(getAuth(request), projectId(request), reportId(request));
  response.setHeader('Content-Type', 'application/pdf');
  response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  response.setHeader('Cache-Control', 'private, no-store');
  response.send(buffer);
};
