import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../shared/errors/app-error.js';
import { ValidationError } from '../shared/errors/validation-error.js';
import { errorEnvelope } from '../shared/utils/api-response.js';
import { logger } from '../config/logger.js';

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  request,
  response,
  _next,
) => {
  if (response.headersSent) return;

  const requestId = String(request.id ?? 'unknown');

  if (error instanceof ZodError) {
    const details = error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));

    const mapped = new ValidationError(
      'Some details are missing or wrong. Check the form and try again.',
      details,
    );

    response
      .status(mapped.httpStatus)
      .json(
        errorEnvelope(
          mapped.code,
          mapped.message,
          requestId,
          mapped.details,
        ),
      );

    return;
  }

  if (error instanceof AppError) {
    response
      .status(error.httpStatus)
      .json(
        errorEnvelope(
          error.code,
          error.message,
          requestId,
          error.details,
        ),
      );

    return;
  }

  logger.error(
    { err: error, requestId },
    'Unhandled request error',
  );

  response
    .status(500)
    .json(
      errorEnvelope(
        'INTERNAL_SERVER_ERROR',
        'An unexpected error occurred',
        requestId,
      ),
    );
};