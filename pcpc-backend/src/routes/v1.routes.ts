import { Router } from 'express';
import { csrfGuard } from '../middleware/csrf-guard.js';
import { createAdminRouter } from '../features/admin/index.js';
// Not exported from the feature's index: the router needs auth, which already uses the audit log, and that would be a cycle.
import { createAuditLogsRouter } from '../features/audit-logs/audit-logs.routes.js';
import { createAttachmentsRouter } from '../features/attachments/index.js';
import { createAuthRouter } from '../features/auth/index.js';
import { createCalendarRouter } from '../features/calendar/index.js';
import { createDisciplinesRouter } from '../features/disciplines/index.js';
import { createDocumentsRouter } from '../features/documents/index.js';
import { createHealthRouter } from '../features/health/index.js';
import { createHomeRouter } from '../features/home/index.js';
import { createOversightRouter } from '../features/oversight/index.js';
import type { HealthRepository } from '../features/health/index.js';
import { createNotificationsRouter } from '../features/notifications/index.js';
import { createObservationsRouter } from '../features/observations/index.js';
import { createSuggestionsRouter } from '../features/suggestions/index.js';
import { createOrganisationsRouter } from '../features/organisations/index.js';
import { createProjectOverviewRouter } from '../features/project-overview/index.js';
import { blockWritesOnClosedProject, createProjectPhasesRouter } from '../features/project-phases/index.js';
import { createProjectsRouter } from '../features/projects/index.js';
import { createSettingsRouter } from '../features/settings/index.js';
import { createProgressRouter } from '../features/progress/index.js';
import { createSimRouter } from '../features/sim/index.js';
import { createSiteInstructionsRouter } from '../features/site-instructions/index.js';
import { createSiteVisitsRouter } from '../features/site-visits/index.js';
import { createUsersRouter } from '../features/users/index.js';

export function createV1Router(healthRepository?: HealthRepository): Router {
  const router = Router();
  router.use(csrfGuard);
  // A closed project can only be read, except by the ICT administrator and the Project Lead.
  router.use('/projects/:projectId', blockWritesOnClosedProject);
  router.use('/health', createHealthRouter(healthRepository));
  router.use('/auth', createAuthRouter());
  router.use(createDisciplinesRouter());
  router.use(createOrganisationsRouter());
  router.use(createUsersRouter());
  router.use(createProjectsRouter());
  router.use(createProjectPhasesRouter());
  router.use(createHomeRouter());
  router.use(createProjectOverviewRouter());
  router.use(createOversightRouter());
  router.use(createCalendarRouter());
  router.use(createNotificationsRouter());
  router.use(createSiteVisitsRouter());
  router.use(createSimRouter());
  router.use(createProgressRouter());
  router.use(createObservationsRouter());
  router.use(createSuggestionsRouter());
  router.use(createSiteInstructionsRouter());
  router.use(createAttachmentsRouter());
  router.use(createDocumentsRouter());
  router.use(createSettingsRouter());
  router.use(createAdminRouter());
  router.use(createAuditLogsRouter());
  return router;
}
