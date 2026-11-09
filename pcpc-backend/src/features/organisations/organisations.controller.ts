import type { RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './organisations.service.js';
import type { CreateOrganisationInput, ListQuery } from './organisations.validation.js';

export const create: RequestHandler = async (request, response) => {
  const meta = { requestId: String(request.id ?? 'unknown') };
  sendSuccess(response, await service.createOrganisation(getAuth(request), request.body as CreateOrganisationInput, meta), 201);
};

export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listOrganisations(request.query as unknown as ListQuery));
};
