/**
 * Works out what an edit really changes. Only fields that were sent AND differ from the current value count, so a
 * save that changes nothing creates no new version and no history entry. `null` is a real value (it clears a field);
 * `undefined` means "not sent, leave it alone".
 */
export interface RecordChanges {
  changes: Record<string, unknown>;
  previous: Record<string, unknown>;
  next: Record<string, unknown>;
}

export function diffRecord(current: object, proposed: Record<string, unknown>): RecordChanges {
  const existing = current as Record<string, unknown>;
  const result: RecordChanges = { changes: {}, previous: {}, next: {} };
  for (const [key, value] of Object.entries(proposed)) {
    if (value === undefined || value === existing[key]) continue;
    result.changes[key] = value;
    result.previous[key] = existing[key] ?? null;
    result.next[key] = value;
  }
  return result;
}
