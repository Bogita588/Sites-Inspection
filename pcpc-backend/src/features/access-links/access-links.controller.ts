import type { RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import type { RegisterAttachmentInput } from '../attachments/index.js';
import * as service from './access-links.service.js';
import type { LinkActionInput } from './access-links.service.js';

const meta = (request: Parameters<RequestHandler>[0]) => ({ requestId: String(request.id ?? 'unknown') });

/** Never kept by browsers or proxies, never indexed, and the address is not passed on to other sites. */
const privateResponse: RequestHandler = (_request, response, next) => {
  response.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' });
  next();
};
export { privateResponse };

export const open: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.openLink(String(request.params['token']), meta(request)));
};

export const requestNew: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.requestNewLink(String(request.params['token']), meta(request)), 202);
};

export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listForInstruction(String(request.params['projectId']), String(request.params['instructionId'])));
};

export const revoke: RequestHandler = async (request, response) => {
  const { projectId, instructionId, userId } = request.params as Record<string, string>;
  sendSuccess(response, await service.revokeForContact(getAuth(request), projectId!, instructionId!, userId!, meta(request)));
};

export const renew: RequestHandler = async (request, response) => {
  const { projectId, instructionId, userId } = request.params as Record<string, string>;
  sendSuccess(response, await service.renewForContact(getAuth(request), projectId!, instructionId!, userId!, meta(request)), 201);
};

const passOf = (request: Parameters<RequestHandler>[0]): string | undefined => request.get('x-link-pass') ?? undefined;
const tokenOf = (request: Parameters<RequestHandler>[0]): string => String(request.params['token']);

export const sendCode: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.sendCode(tokenOf(request), meta(request)), 202);
};

export const verifyCode: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.verifyCode(tokenOf(request), String((request.body as { code: string }).code), meta(request)));
};

export const act: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.performAction(tokenOf(request), passOf(request), request.body as LinkActionInput, meta(request)));
};

export const registerFile: RequestHandler = async (request, response) => {
  const result = await service.registerFile(tokenOf(request), passOf(request), request.body as RegisterAttachmentInput, meta(request));
  sendSuccess(response, { attachment: result.attachment, upload: result.upload }, result.created ? 201 : 200);
};

export const confirmFile: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.confirmFile(tokenOf(request), passOf(request), String(request.params['attachmentId']), meta(request)));
};

export const pdf: RequestHandler = async (request, response) => {
  const { buffer, filename } = await service.linkPdf(tokenOf(request));
  response.setHeader('Content-Type', 'application/pdf');
  response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.send(buffer);
};
