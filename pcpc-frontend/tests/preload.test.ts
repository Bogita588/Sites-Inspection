import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { preloadImages, resetPreloaded } from '@/lib/preload';

const made: string[] = [];
class FakeImage {
  decoding = '';
  set src(value: string) {
    made.push(value);
  }
}
const setConnection = (value: unknown) => Object.defineProperty(navigator, 'connection', { value, configurable: true });

beforeEach(() => {
  made.length = 0;
  resetPreloaded();
  vi.stubGlobal('Image', FakeImage);
  setConnection(undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  setConnection(undefined);
});

describe('quiet photo preloading', () => {
  it('fetches each link once, and skips empty ones', () => {
    preloadImages(['https://f.test/a', undefined, null, 'https://f.test/b']);
    preloadImages(['https://f.test/a']);
    expect(made).toEqual(['https://f.test/a', 'https://f.test/b']);
  });

  it('fetches nothing when the device asks to save data', () => {
    setConnection({ saveData: true });
    preloadImages(['https://f.test/a']);
    expect(made).toEqual([]);
  });

  it('fetches nothing on a very slow connection', () => {
    setConnection({ effectiveType: '2g' });
    preloadImages(['https://f.test/a']);
    expect(made).toEqual([]);
  });
});
