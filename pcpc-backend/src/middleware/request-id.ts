import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const requestIdMiddleware: RequestHandler = (request, response, next) => {
  const incoming = request.get('x-request-id');
  request.id = incoming && UUID_PATTERN.test(incoming) ? incoming : randomUUID();
  response.setHeader('x-request-id', request.id);
  next();
};
