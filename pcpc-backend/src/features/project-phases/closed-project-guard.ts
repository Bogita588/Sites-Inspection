import type { RequestHandler } from 'express';
import { ForbiddenError } from '../../shared/errors/forbidden-error.js';
import { authenticate } from '../auth/index.js';
import { can } from '../authorization/index.js';
import * as repo from './project-phases.repository.js';

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A closed project is read-only. Mounted on /projects/:projectId, it refuses every change under a closed project, whatever the person's
 * role on it, unless they hold the platform permission project:edit (the ICT administrator and the Project Lead). The phase endpoint is
 * left alone so a closed project can be reopened; it has its own rules. Reading is never blocked.
 */
export const blockWritesOnClosedProject: RequestHandler = (request, response, next) => {
  const projectId = request.params['projectId'];
  if (READS.has(request.method) || typeof projectId !== 'string' || !UUID.test(projectId) || request.path === '/phase') return next();
  // Sign-in is checked first, so a person who is not signed in is told that rather than anything about the project.
  void authenticate(request, response, async (authError?: unknown) => {
    if (authError) return next(authError);
    try {
      const project = await repo.findProject(projectId);
      if (project?.lifecyclePhase === 'closed' && request.auth && !(await can(request.auth.userId, 'project:edit'))) {
        throw new ForbiddenError('This project is closed, so it can only be read. The ICT administrator or the Project Lead can reopen it.');
      }
      next();
    } catch (error) {
      next(error);
    }
  });
};
