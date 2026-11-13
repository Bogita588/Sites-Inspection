import { Router } from 'express';
import { authenticate } from '../auth/index.js';
import * as controller from './home.controller.js';

export function createHomeRouter(): Router {
  const router = Router();
  // The signed-in person's own first page. It only counts and lists what they may already see.
  router.get('/me/overview', authenticate, controller.overview);
  return router;
}
