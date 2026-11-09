import type { RequestHandler } from 'express';

export interface LivenessStatus {
  status: 'ok';
  uptime: number;
  timestamp: string;
}

export interface ReadinessStatus {
  status: 'ready';
}

export interface HealthRepository {
  checkDatabase(): Promise<boolean>;
}

export interface HealthController {
  liveness: RequestHandler;
  readiness: RequestHandler;
}