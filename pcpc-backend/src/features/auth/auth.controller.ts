import type { Request, RequestHandler } from 'express';
import { UnauthorizedError } from '../../shared/errors/unauthorized-error.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './auth.service.js';
import { REFRESH_COOKIE, clearSessionCookies, readCookie, setSessionCookies } from './cookies.js';
import type { z } from 'zod';
import type { loginBodySchema } from './auth.validation.js';

function metaFrom(request: Request): service.RequestMeta {
  return { requestId: String(request.id ?? 'unknown'), userAgent: request.get('user-agent') ?? null };
}

export const login: RequestHandler = async (request, response) => {
  const body = request.body as z.infer<typeof loginBodySchema>;
  const session = await service.login(body.email, body.password, metaFrom(request));
  setSessionCookies(response, session.accessToken, session.refreshToken);
  sendSuccess(response, { user: session.user });
};

export const refresh: RequestHandler = async (request, response) => {
  const token = readCookie(request, REFRESH_COOKIE);
  if (!token) throw new UnauthorizedError('Session is invalid or has expired');
  try {
    const session = await service.refresh(token, metaFrom(request));
    setSessionCookies(response, session.accessToken, session.refreshToken);
    sendSuccess(response, { user: session.user });
  } catch (error) {
    clearSessionCookies(response);
    throw error;
  }
};

export const logout: RequestHandler = async (request, response) => {
  await service.logout(readCookie(request, REFRESH_COOKIE), metaFrom(request));
  clearSessionCookies(response);
  sendSuccess(response, { loggedOut: true });
};

export const me: RequestHandler = async (request, response) => {
  if (!request.auth) throw new UnauthorizedError();
  sendSuccess(response, await service.getProfile(request.auth.userId));
};
