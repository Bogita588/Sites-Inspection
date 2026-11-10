import { isApiError } from '@/lib/api';

/**
 * A sentence a person on site can act on. The server's own message is used where it is already
 * plain ("This record was changed by someone else"); technical failures get a safe fallback.
 */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!isApiError(error)) return fallback;
  if (error.isNetworkError) return 'No connection. Check your signal and try again.';
  if (error.status === 403) return 'You do not have permission to do that.';
  if (error.status === 409) return error.message || 'Someone else changed this record. Reload and try again.';
  if (error.status === 429) return 'Too many attempts. Wait a minute and try again.';
  if (error.status >= 500) return fallback;
  const first = error.details.find((detail) => detail.message);
  if (error.code === 'VALIDATION_ERROR' && first) return first.field ? `${first.field}: ${first.message}` : (first.message ?? fallback);
  return error.message || fallback;
}
