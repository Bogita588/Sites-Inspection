import { Router } from 'express';
import { validateRequest } from '../../middleware/validate-request.js';
import { authenticate } from '../auth/index.js';
import * as controller from './calendar.controller.js';
import { calendarQuery } from './calendar.validation.js';

export function createCalendarRouter(): Router {
  const router = Router();
  // Across projects, so there is no project in the path: the service limits it to what the person may see.
  router.get('/calendar', authenticate, validateRequest({ query: calendarQuery }), controller.calendar);
  return router;
}
