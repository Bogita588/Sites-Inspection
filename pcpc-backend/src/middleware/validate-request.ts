import type { RequestHandler } from 'express';
import { z } from 'zod';
import { ValidationError } from '../shared/errors/validation-error.js';

export interface RequestSchemas {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
}

export function validateRequest(schemas: RequestSchemas): RequestHandler {
  return (request, _response, next) => {
    try {
      if (schemas.body) request.body = schemas.body.parse(request.body);
      if (schemas.query) Object.defineProperty(request, 'query', { value: schemas.query.parse(request.query), configurable: true });
      if (schemas.params) Object.defineProperty(request, 'params', { value: schemas.params.parse(request.params), configurable: true });
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        const details = error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
        next(new ValidationError('Some details are missing or wrong. Check the form and try again.', details));
        return;
      }
      next(error);
    }
  };
}
