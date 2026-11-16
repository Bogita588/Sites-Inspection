import type { Request, RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './users.service.js';
import type { CreateUserInput, ListQuery, UpdateUserInput } from './users.validation.js';

const meta = (request: Request): service.RequestMeta => ({ requestId: String(request.id ?? 'unknown') });
const userId = (request: Request): string => String(request.params['userId']);

export const create: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.createUser(getAuth(request), request.body as CreateUserInput, meta(request)), 201);
};
export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listUsers(request.query as unknown as ListQuery));
};
export const get: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.getUser(userId(request)));
};
export const setStatus: RequestHandler = async (request, response) => {
  const body = request.body as { status: 'active' | 'disabled' };
  sendSuccess(response, await service.setStatus(getAuth(request), userId(request), body.status, meta(request)));
};
export const resetPassword: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.issuePasswordReset(getAuth(request), userId(request), meta(request)), 201);
};
export const update: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.updateUser(getAuth(request), userId(request), request.body as UpdateUserInput, meta(request)));
};
export const resendInvite: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.resendInvite(getAuth(request), userId(request), meta(request)), 201);
};
export const grantRole: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.grantSystemRole(getAuth(request), userId(request), String(request.params['roleKey']), meta(request)));
};
export const revokeRole: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.revokeSystemRole(getAuth(request), userId(request), String(request.params['roleKey']), meta(request)));
};
