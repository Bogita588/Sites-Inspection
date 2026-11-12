import { Router } from 'express';
import { csrfGuard } from '../middleware/csrf-guard.js';
import { createAttachmentsRouter } from '../features/attachments/index.js';
import { createAuthRouter } from '../features/auth/index.js';
import { createDefectsRouter } from '../features/defects/index.js';
import { createDisciplinesRouter } from '../features/disciplines/index.js';
import { createDocumentsRouter } from '../features/documents/index.js';
import { createHealthRouter } from '../features/health/index.js';
import type { HealthRepository } from '../features/health/index.js';
import { createMeetingsRouter } from '../features/meetings/index.js';
import { createObservationsRouter } from '../features/observations/index.js';
import { createOrganisationsRouter } from '../features/organisations/index.js';
import { createProjectsRouter } from '../features/projects/index.js';
import { createSettingsRouter } from '../features/settings/index.js';
import { createSimRouter } from '../features/sim/index.js';
import { createSiteInstructionsRouter } from '../features/site-instructions/index.js';
import { createSiteVisitsRouter } from '../features/site-visits/index.js';
import { createUsersRouter } from '../features/users/index.js';

export function createV1Router(healthRepository?: HealthRepository): Router {
  const router = Router();
  router.use(csrfGuard);
  router.use('/health', createHealthRouter(healthRepository));
  router.use('/auth', createAuthRouter());
  router.use(createDisciplinesRouter());
  router.use(createOrganisationsRouter());
  router.use(createUsersRouter());
  router.use(createProjectsRouter());
  router.use(createSiteVisitsRouter());
  router.use(createSimRouter());
  router.use(createObservationsRouter());
  router.use(createSiteInstructionsRouter());
  router.use(createDefectsRouter());
  router.use(createAttachmentsRouter());
  router.use(createDocumentsRouter());
  router.use(createMeetingsRouter());
  router.use(createSettingsRouter());
  return router;
}
