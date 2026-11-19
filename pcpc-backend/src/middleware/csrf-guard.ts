import type { RequestHandler } from 'express';
import { ForbiddenError } from '../shared/errors/forbidden-error.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const CSRF_HEADER = 'x-csrf-protection';

/**
 * Cookie auth needs CSRF protection (Engineering Rule 6). Every mutating
 * request must carry a custom header. Browsers cannot send a custom header
 * cross-site without a CORS preflight, and CORS only allows our own origins.
 * Combined with SameSite=Lax cookies this blocks cross-site request forgery.
 */
export const csrfGuard: RequestHandler = (request, _response, next) => {
  if (MUTATING_METHODS.has(request.method) && request.get(CSRF_HEADER) !== '1') {
    next(new ForbiddenError('Your session could not be checked. Reload the page and sign in again.'));
    return;
  }
  next();
};
