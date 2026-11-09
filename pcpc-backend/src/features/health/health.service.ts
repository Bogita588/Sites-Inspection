import type { HealthRepository, LivenessStatus, ReadinessStatus } from './types.js';

export function createHealthService(repository: HealthRepository) {
  return {
    getLiveness(): LivenessStatus {
      return { status: 'ok', uptime: process.uptime(), timestamp: new Date().toISOString() };
    },
    async getReadiness(): Promise<ReadinessStatus> {
      const databaseAvailable = await repository.checkDatabase();
      if (!databaseAvailable) throw new Error('Database readiness check failed');
      return { status: 'ready' };
    },
  };
}
