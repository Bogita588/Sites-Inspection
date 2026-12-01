import type { Request, RequestHandler } from 'express';
import { UnauthorizedError } from '../../shared/errors/unauthorized-error.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './auth.service.js';
import { REFRESH_COOKIE, clearSessionCookies, readCookie, setSessionCookies } from './cookies.js';
import type { z } from 'zod';
import type { acceptInviteBodySchema, changePasswordBodySchema, forgotPasswordBodySchema, loginBodySchema, resetPasswordBodySchema } from './auth.validation.js';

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
  if (!token) throw new UnauthorizedError('Your session has ended. Sign in again.');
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

export const acceptInvite: RequestHandler = async (request, response) => {
  const body = request.body as z.infer<typeof acceptInviteBodySchema>;
  await service.acceptInvite(body.token, body.password, metaFrom(request));
  sendSuccess(response, { accepted: true });
};

export const resetPassword: RequestHandler = async (request, response) => {
  const body = request.body as z.infer<typeof resetPasswordBodySchema>;
  await service.resetPassword(body.token, body.password, metaFrom(request));
  sendSuccess(response, { reset: true });
};

/**
 * Always answers the same way, whether or not the email belongs to an account: the response must never tell a caller which addresses
 * are registered. If it does exist and is active, an email with a one-time link has just been sent.
 */
export const forgotPassword: RequestHandler = async (request, response) => {
  const body = request.body as z.infer<typeof forgotPasswordBodySchema>;
  await service.requestPasswordReset(body.email, metaFrom(request));
  sendSuccess(response, { requested: true }, 202);
};

/** Signs the user out everywhere, including this device, so they sign in again with the new password. */
export const changePassword: RequestHandler = async (request, response) => {
  if (!request.auth) throw new UnauthorizedError();
  const body = request.body as z.infer<typeof changePasswordBodySchema>;
  await service.changePassword(request.auth.userId, body.currentPassword, body.newPassword, metaFrom(request));
  clearSessionCookies(response);
  sendSuccess(response, { changed: true });
};
