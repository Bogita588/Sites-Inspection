import type { HealthController, HealthRepository } from './types.js';
import { AppError } from '../../shared/errors/app-error.js';
import { sendSuccess } from '../../shared/utils/api-response.js';
import { createHealthService } from './health.service.js';

export function createHealthController(
  repository: HealthRepository,
): HealthController {
  const service = createHealthService(repository);

  const liveness: HealthController['liveness'] = (_request, response) => {
    sendSuccess(response, service.getLiveness());
  };

  const readiness: HealthController['readiness'] = async (
    _request,
    response,
  ) => {
    try {
      const result = await service.getReadiness();
      sendSuccess(response, result);
    } catch {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Database is not available',
        503,
      );
    }
  };

  return {
    liveness,
    readiness,
  };
}