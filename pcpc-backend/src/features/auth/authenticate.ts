import type { RequestHandler } from 'express';
import { UnauthorizedError } from '../../shared/errors/unauthorized-error.js';
import { authenticateAccessToken } from './auth.service.js';
import { ACCESS_COOKIE, readCookie } from './cookies.js';

/** Sets `request.auth` from the access-token cookie, or rejects with 401. */
export const authenticate: RequestHandler = async (request, _response, next) => {
  try {
    const token = readCookie(request, ACCESS_COOKIE);
    const user = token ? await authenticateAccessToken(token) : null;
    if (!user) throw new UnauthorizedError();
    request.auth = user;
    next();
  } catch (error) {
    next(error);
  }
};
