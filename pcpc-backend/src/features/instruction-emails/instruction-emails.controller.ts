import type { RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import * as service from './instruction-emails.service.js';

type Req = Parameters<RequestHandler>[0];
const meta = (request: Req) => ({ requestId: String(request.id ?? 'unknown') });
const ids = (request: Req) => request.params as Record<string, string>;

export const prepare: RequestHandler = async (request, response) => {
  const { projectId, instructionId } = ids(request);
  sendSuccess(response, await service.prepare(getAuth(request), projectId!, instructionId!, meta(request), request.body ?? {}), 201);
};

export const status: RequestHandler = async (request, response) => {
  const { projectId, instructionId } = ids(request);
  sendSuccess(response, await service.status(projectId!, instructionId!));
};

export const opened: RequestHandler = async (request, response) => {
  const { projectId, instructionId, emailId } = ids(request);
  sendSuccess(response, await service.markOpened(getAuth(request), projectId!, instructionId!, emailId!));
};

export const confirm: RequestHandler = async (request, response) => {
  const { projectId, instructionId, emailId } = ids(request);
  sendSuccess(response, await service.confirmSent(getAuth(request), projectId!, instructionId!, emailId!, meta(request)));
};

export const send: RequestHandler = async (request, response) => {
  const { projectId, instructionId, emailId } = ids(request);
  sendSuccess(response, await service.sendFromPlatform(getAuth(request), projectId!, instructionId!, emailId!, meta(request)));
};
