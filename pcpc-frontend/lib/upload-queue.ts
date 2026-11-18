/**
 * Runs `work` for every item, a few at a time (default 3), so a batch of photos on a weak site connection neither floods it nor goes one
 * by one. One item failing never stops the others. Returns the items that failed, with the reason, in the order they were given.
 */
export async function runPool<T>(items: readonly T[], work: (item: T) => Promise<void>, concurrency = 3): Promise<{ item: T; error: unknown }[]> {
  const failures = new Map<number, { item: T; error: unknown }>();
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const position = next++;
      const item = items[position] as T;
      try {
        await work(item);
      } catch (error) {
        failures.set(position, { item, error });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return [...failures.entries()].sort((a, b) => a[0] - b[0]).map(([, failure]) => failure);
}

/** The most files one choice may add at a time. */
export const MAX_FILES_AT_ONCE = 10;
