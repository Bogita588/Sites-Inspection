import type { RequestHandler } from 'express';
import { errorEnvelope } from '../shared/utils/api-response.js';

export const notFoundHandler: RequestHandler = (request, response) => {
  response
    .status(404)
    .json(
      errorEnvelope(
        'NOT_FOUND',
        `Route ${request.method} ${request.path} not found`,
        String(request.id ?? 'unknown'),
      ),
    );
};