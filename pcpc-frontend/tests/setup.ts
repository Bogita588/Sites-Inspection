import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Vitest does not do this for us: without it every render stays in the page for the next test.
afterEach(() => cleanup());

// Newer versions of Node ship an experimental `localStorage` that, with no storage file given, hides the one the test browser (jsdom)
// provides: `window.localStorage` is then undefined. Give the tests a plain in-memory one whenever that happens, so they behave the
// same on every Node version. The app itself never needs this; it already copes with storage that is missing or blocked.
const hasStorage = () => {
  try {
    return Boolean(window.localStorage);
  } catch {
    // Some versions throw instead of returning nothing.
    return false;
  }
};

if (typeof window !== 'undefined' && !hasStorage()) {
  // The methods go on `Storage.prototype`, as in a real browser, so tests that spy on `Storage.prototype` (to simulate blocked storage) still work.
  const entries = new Map<string, string>();
  const methods: Record<string, unknown> = {
    clear: () => entries.clear(),
    getItem: (key: string) => entries.get(String(key)) ?? null,
    key: (index: number) => [...entries.keys()][index] ?? null,
    removeItem: (key: string) => void entries.delete(String(key)),
    setItem: (key: string, value: string) => void entries.set(String(key), String(value)),
  };
  for (const [name, value] of Object.entries(methods)) Object.defineProperty(Storage.prototype, name, { value, configurable: true, writable: true });
  Object.defineProperty(Storage.prototype, 'length', { get: () => entries.size, configurable: true });
  const memory = Object.create(Storage.prototype) as Storage;
  for (const target of [window, globalThis]) Object.defineProperty(target, 'localStorage', { value: memory, configurable: true, writable: true });
}
