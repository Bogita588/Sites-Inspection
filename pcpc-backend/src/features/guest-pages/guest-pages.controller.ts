import type { RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import * as service from './guest-pages.service.js';
import type { ActionInput } from './guest-pages.validation.js';

const meta = (request: Parameters<RequestHandler>[0]) => ({ requestId: String(request.id ?? 'unknown') });
const passOf = (request: Parameters<RequestHandler>[0]): string | undefined => request.get('x-link-pass') ?? undefined;
const tokenOf = (request: Parameters<RequestHandler>[0]): string => String(request.params['token']);

/** Never kept by browsers or proxies, never indexed, and the address is not passed on to other sites. */
export const privateResponse: RequestHandler = (_request, response, next) => {
  response.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' });
  next();
};

export const create: RequestHandler = async (request, response) => {
  const { projectId, visitId } = request.params as Record<string, string>;
  sendSuccess(response, await service.createPage(getAuth(request), projectId!, visitId!, request.body as { recipientUserId: string }, meta(request)), 201);
};
export const list: RequestHandler = async (request, response) => {
  const { projectId, visitId } = request.params as Record<string, string>;
  sendSuccess(response, await service.listPages(projectId!, visitId!));
};
export const extend: RequestHandler = async (request, response) => {
  const { projectId, pageId } = request.params as Record<string, string>;
  sendSuccess(response, await service.extendPage(getAuth(request), projectId!, pageId!, meta(request)));
};
export const revoke: RequestHandler = async (request, response) => {
  const { projectId, pageId } = request.params as Record<string, string>;
  sendSuccess(response, await service.revokePage(getAuth(request), projectId!, pageId!, meta(request)));
};

export const open: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.openPage(tokenOf(request), meta(request)));
};
export const sendCode: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.sendCode(tokenOf(request), meta(request)), 202);
};
export const verifyCode: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.verifyCode(tokenOf(request), String((request.body as { code: string }).code), meta(request)));
};
export const act: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.performAction(tokenOf(request), passOf(request), request.body as ActionInput, meta(request)));
};
export const registerFile: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.registerFile(tokenOf(request), passOf(request), request.body as Parameters<typeof service.registerFile>[2], meta(request)), 201);
};
export const confirmFile: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.confirmFile(tokenOf(request), passOf(request), String(request.params['attachmentId']), meta(request)));
};
export const pdf: RequestHandler = async (request, response) => {
  const { buffer, filename } = await service.pagePdf(tokenOf(request));
  response.setHeader('Content-Type', 'application/pdf');
  response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.send(buffer);
};
