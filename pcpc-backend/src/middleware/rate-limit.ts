import { rateLimit, type Options } from 'express-rate-limit';
import { errorEnvelope } from '../shared/utils/api-response.js';

export function createRateLimiter(options: Partial<Options> = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (request, response) => {
      response
        .status(429)
        .json(
          errorEnvelope(
            'RATE_LIMITED',
            'Too many requests',
            String(request.id ?? 'unknown'),
          ),
        );
    },
    ...options,
  });
}

export const generalRateLimiter = createRateLimiter();