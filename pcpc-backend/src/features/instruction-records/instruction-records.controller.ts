import type { RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { getAuth } from '../../shared/utils/request-auth.js';
import * as service from './instruction-records.service.js';

export const record: RequestHandler = async (request, response) => {
  const { projectId, instructionId } = request.params as Record<string, string>;
  sendSuccess(response, await service.recordForContractor(getAuth(request), projectId!, instructionId!, request.body, { requestId: String(request.id ?? 'unknown') }), 201);
};
