import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './documents.service.js';
import type { AddRevisionInput, CreateDocumentInput, DecisionInput, ListQuery } from './documents.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const projectId = (request: Request): string => String(request.params['projectId']);
const documentId = (request: Request): string => String(request.params['documentId']);

export const create: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.createDocument(getAuth(request), projectId(request), request.body as CreateDocumentInput, meta(request)), 201);
};
export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listDocuments(getAuth(request), projectId(request), request.query as unknown as ListQuery));
};
export const get: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getDocument(getAuth(request), projectId(request), documentId(request)));
};
export const addRevision: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.addRevision(getAuth(request), projectId(request), documentId(request), request.body as AddRevisionInput, meta(request)), 201);
};
export const decide: RequestHandler = async (request, response) => {
  sendSuccess(
    response,
    await service.decide(getAuth(request), projectId(request), documentId(request), String(request.params['revisionId']), request.body as DecisionInput, meta(request)),
  );
};
