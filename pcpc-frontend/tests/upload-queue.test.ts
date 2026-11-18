import { describe, expect, it } from 'vitest';

import { runPool } from '@/lib/upload-queue';

describe('running uploads a few at a time', () => {
  it('never runs more than the limit at once, and does every item', async () => {
    let running = 0;
    let peak = 0;
    const done: number[] = [];
    const failed = await runPool([1, 2, 3, 4, 5, 6, 7], async (n) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      done.push(n);
    });
    expect(failed).toEqual([]);
    expect(peak).toBe(3);
    expect(done.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('carries on after one fails, and reports the ones that failed in the order given, with why', async () => {
    const done: number[] = [];
    const failed = await runPool([1, 2, 3, 4], async (n) => {
      if (n === 2 || n === 4) throw new Error(`bad ${n}`);
      done.push(n);
    });
    expect(done.sort()).toEqual([1, 3]);
    expect(failed.map(({ item }) => item)).toEqual([2, 4]);
    expect((failed[0]!.error as Error).message).toBe('bad 2');
  });

  it('copes with nothing to do', async () => {
    expect(await runPool([], async () => {})).toEqual([]);
  });
});
