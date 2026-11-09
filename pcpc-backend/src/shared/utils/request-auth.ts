import type { Request } from 'express';
import { UnauthorizedError } from '../errors/unauthorized-error.js';
import type { AuthContext } from '../types/express-auth.js';

export function getAuth(request: Request): AuthContext {
  if (!request.auth) throw new UnauthorizedError();
  return request.auth;
}
