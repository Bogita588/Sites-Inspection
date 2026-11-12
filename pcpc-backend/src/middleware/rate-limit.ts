import { rateLimit, type Options } from 'express-rate-limit';
import { errorEnvelope } from '../shared/utils/api-response.js';

const DEFAULT_GENERAL_LIMIT = 300;

/**
 * How many requests one visitor address may make in 15 minutes (the general limit).
 *
 * Behind the hosting set-up every visitor reaches the API through the same few addresses (the web
 * app's host, then the proxy), so ALL users share this allowance. Raise it with RATE_LIMIT_MAX in the
 * server's .env (see deploy/DEPLOYMENT.md). Anything that is not a whole number from 10 to 1,000,000
 * is ignored and the default of 300 is used.
 */
export function generalLimit(source: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(source['RATE_LIMIT_MAX']);
  return Number.isInteger(raw) && raw >= 10 && raw <= 1_000_000 ? raw : DEFAULT_GENERAL_LIMIT;
}

export function createRateLimiter(options: Partial<Options> = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: generalLimit(),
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
