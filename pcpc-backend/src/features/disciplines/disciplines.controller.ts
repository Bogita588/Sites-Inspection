import type { RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { listDisciplines } from './disciplines.service.js';

export const list: RequestHandler = async (_request, response) => {
  sendSuccess(response, await listDisciplines());
};
