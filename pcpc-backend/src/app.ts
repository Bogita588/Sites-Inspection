import './shared/validation/plain-messages.js';
import express, { type Express } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { corsMiddleware } from './config/cors.js';
import { logger } from './config/logger.js';
import { generalRateLimiter } from './middleware/rate-limit.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFoundHandler } from './middleware/not-found.js';
import { createV1Router } from './routes/v1.routes.js';
import type { HealthRepository } from './features/health/index.js';

export interface AppOptions {
  healthRepository?: HealthRepository;
  trustProxy?: boolean | number | string;
}

const httpLogger = pinoHttp({
  logger,
  genReqId: (request) => request.id ?? 'missing-request-id',
  customProps: (request) => ({
    requestId: request.id,
  }),
  serializers: {
    req: (request) => ({
      id: request.id,
      method: request.method,
      url: request.url,
    }),
    // Status only. The full header dump was noise and buried real problems.
    res: (response) => ({
      statusCode: response.statusCode,
    }),
  },
});

export function createApp(options: AppOptions = {}): Express {
  const app = express();
  // Configure the trusted proxy hop count explicitly when deploying behind a known proxy.
  app.set('trust proxy', options.trustProxy ?? false);
  app.use(requestIdMiddleware);
  app.use(httpLogger);
  app.use(helmet());
  app.use(corsMiddleware);
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(generalRateLimiter);
  app.use('/api/v1', createV1Router(options.healthRepository));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
