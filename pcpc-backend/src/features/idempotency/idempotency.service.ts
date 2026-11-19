import { ConflictError } from '../../shared/errors/conflict-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import { IDEMPOTENCY_DEFAULT_TTL_MS } from './idempotency.constants.js';
import { idempotencyRepository } from './idempotency.repository.js';
import type { BeginResult, IdempotencyRecord } from './idempotency.types.js';

/**
 * Starts or replays an idempotent operation.
 * - `new`: the caller owns the key and must call `complete` afterwards.
 *   This is also returned when an expired key is reset.
 * - `replay`: the same request already completed; return the stored response.
 * - `in_progress`: the same request is still running elsewhere.
 * The same key with a different request hash throws ConflictError.
 */
export async function begin(
  userId: string,
  key: string,
  requestHash: string,
): Promise<BeginResult> {
  const expiresAt = new Date(Date.now() + IDEMPOTENCY_DEFAULT_TTL_MS);
  if (await idempotencyRepository.claim(userId, key, requestHash, expiresAt)) {
    return { status: 'new' };
  }

  const existing = await idempotencyRepository.find(userId, key);
  if (!existing) {
    // Only reachable if the row was purged between the two statements.
    throw new ConflictError('Something changed while saving. Try again.');
  }
  if (existing.requestHash !== requestHash) {
    throw new ConflictError('This request was already sent with different details. Reload the page and try again.');
  }
  if (existing.responseStatus === null) {
    return { status: 'in_progress' };
  }
  return {
    status: 'replay',
    responseStatus: existing.responseStatus,
    responseBody: existing.responseBody,
  };
}

/** Stores the final response so later `begin` calls with the same request replay it. */
export async function complete(
  userId: string,
  key: string,
  responseStatus: number,
  responseBody: unknown,
): Promise<void> {
  const saved = await idempotencyRepository.saveResponse(userId, key, responseStatus, responseBody);
  if (!saved) throw new NotFoundError('Idempotency key not found');
}

export function find(userId: string, key: string): Promise<IdempotencyRecord | null> {
  return idempotencyRepository.find(userId, key);
}
