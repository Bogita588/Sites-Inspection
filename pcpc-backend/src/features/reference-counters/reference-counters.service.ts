import type { Tx } from '../../database/transaction.js';
import { RECORD_TYPE_PREFIXES, type RecordType } from '../../shared/constants/database.js';
import { referenceCountersRepository } from './reference-counters.repository.js';

export const REFERENCE_NUMBER_MIN_DIGITS = 4;

/** `SV-0012`. Numbers above 9999 keep growing (`SV-10000`) and are never truncated. */
export function formatReference(recordType: RecordType, number: number): string {
  const digits = String(number).padStart(REFERENCE_NUMBER_MIN_DIGITS, '0');
  return `${RECORD_TYPE_PREFIXES[recordType]}-${digits}`;
}

/**
 * Allocates the next human-readable reference for a project and record type.
 * `tx` is required. Call it in the same transaction as the insert that uses
 * the reference, so a rolled-back insert does not consume a number.
 */
export async function nextReference(
  tx: Tx,
  projectId: string,
  recordType: RecordType,
): Promise<string> {
  const number = await referenceCountersRepository.increment(projectId, recordType, tx);
  return formatReference(recordType, number);
}
