import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './site-instructions.service.js';
import type { CreateInstructionInput, ListQuery, ResponseInput, TransitionInput, UpdateDraftInput, AmendInstructionInput } from './site-instructions.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const projectId = (request: Request): string => String(request.params['projectId']);
const instructionId = (request: Request): string => String(request.params['instructionId']);

export const create: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.createInstruction(getAuth(request), projectId(request), request.body as CreateInstructionInput, meta(request)), 201);
};

export const updateDraft: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.updateDraft(getAuth(request), projectId(request), instructionId(request), request.body as UpdateDraftInput, meta(request)));
};

export const amend: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.amendInstruction(getAuth(request), projectId(request), instructionId(request), request.body as AmendInstructionInput, meta(request)));
};

export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listInstructions(getAuth(request), projectId(request), request.query as unknown as ListQuery));
};

export const get: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getInstruction(getAuth(request), projectId(request), instructionId(request)));
};

export const transition: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.transition(getAuth(request), projectId(request), instructionId(request), request.body as TransitionInput, meta(request)));
};

export const history: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getHistory(getAuth(request), projectId(request), instructionId(request)));
};

export const addResponse: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.addResponse(getAuth(request), projectId(request), instructionId(request), request.body as ResponseInput, meta(request)), 201);
};

export const listResponses: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listResponses(getAuth(request), projectId(request), instructionId(request)));
};

export const pdf: RequestHandler = async (request, response) => {
  const { buffer, filename } = await service.instructionSheet(getAuth(request), projectId(request), instructionId(request));
  response.setHeader('Content-Type', 'application/pdf');
  response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  response.setHeader('Cache-Control', 'private, no-store');
  response.send(buffer);
};
