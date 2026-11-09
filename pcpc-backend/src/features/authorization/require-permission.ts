import type { Request, RequestHandler } from 'express';
import { UnauthorizedError } from '../../shared/errors/unauthorized-error.js';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import type { PermissionKey } from '../../database/seeds/config/permissions.catalog.js';
import { can } from './authorization.service.js';

export function projectIdFromParams(request: Request): string | undefined {
  const value: unknown = request.params['projectId'];
  return typeof value === 'string' ? value : undefined;
}

/**
 * Route guard. Use after `authenticate`:
 *   router.post('/projects/:projectId/instructions',
 *     authenticate, requirePermission('instruction:issue', projectIdFromParams), handler)
 */
export function requirePermission(
  permission: PermissionKey,
  resolveProjectId?: (request: Request) => string | undefined,
): RequestHandler {
  return async (request, _response, next) => {
    try {
      if (!request.auth) throw new UnauthorizedError();
      const projectId = resolveProjectId?.(request);
      const allowed = await can(request.auth.userId, permission, { projectId });
      if (!allowed) throw new ForbiddenError();
      next();
    } catch (error) {
      next(error);
    }
  };
}
