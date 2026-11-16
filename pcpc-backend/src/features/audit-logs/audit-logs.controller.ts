import type { RequestHandler } from 'express';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { auditFacets, searchAuditEntries } from './audit-logs.service.js';
import type { SearchQuery } from './audit-logs.validation.js';

export const search: RequestHandler = async (request, response) => {
  const { limit, offset, ...filter } = request.query as unknown as SearchQuery;
  const page = await searchAuditEntries(filter, { limit, offset });
  sendSuccess(response, page.items, 200, { total: page.total, limit: page.limit, offset: page.offset });
};

export const facets: RequestHandler = async (_request, response) => {
  sendSuccess(response, await auditFacets());
};
