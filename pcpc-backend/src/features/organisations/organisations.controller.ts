import type { RequestHandler } from 'express';
import { getAuth } from '../../shared/utils/request-auth.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import * as service from './organisations.service.js';
import type { CreateOrganisationInput, ListQuery, LogoInput, UpdateOrganisationInput } from './organisations.validation.js';

export const create: RequestHandler = async (request, response) => {
  const meta = { requestId: String(request.id ?? 'unknown') };
  sendSuccess(response, await service.createOrganisation(getAuth(request), request.body as CreateOrganisationInput, meta), 201);
};

export const list: RequestHandler = async (request, response) => {
  sendSuccess(response, await service.listOrganisations(request.query as unknown as ListQuery));
};

export const update: RequestHandler = async (request, response) => {
  const meta = { requestId: String(request.id ?? 'unknown') };
  sendSuccess(response, await service.updateOrganisation(getAuth(request), String(request.params['organisationId']), request.body as UpdateOrganisationInput, meta));
};

const orgId = (request: Parameters<RequestHandler>[0]): string => String(request.params['organisationId']);
const metaOf = (request: Parameters<RequestHandler>[0]) => ({ requestId: String(request.id ?? 'unknown') });

export const setLogo: RequestHandler = async (request, response) => {
  await service.setLogo(getAuth(request), orgId(request), request.body as LogoInput, metaOf(request));
  sendSuccess(response, { hasLogo: true });
};

export const clearLogo: RequestHandler = async (request, response) => {
  await service.clearLogo(getAuth(request), orgId(request), metaOf(request));
  sendSuccess(response, { hasLogo: false });
};

export const logo: RequestHandler = async (request, response) => {
  const found = await service.getLogo(orgId(request));
  response.setHeader('Cache-Control', 'private, max-age=300');
  response.type(found.contentType).send(found.data);
};
