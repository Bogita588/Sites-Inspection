import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { applyTheme, chooseTheme, deviceTheme, storedTheme, THEME_KEY, THEME_SCRIPT } from '@/lib/theme';

const device = (dark: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: dark && query.includes('dark'), addEventListener: vi.fn(), removeEventListener: vi.fn() }));

beforeEach(() => {
  document.documentElement.classList.remove('dark');
  window.localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('light and dark', () => {
  it('follows the device until the person chooses', () => {
    device(true);
    expect(deviceTheme()).toBe('dark');
    device(false);
    expect(deviceTheme()).toBe('light');
    expect(storedTheme()).toBeNull();
  });

  it('applies the theme to the page and to the phone\'s browser bar', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#0e1438">';
    applyTheme('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#1b1d22');
    applyTheme('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#0e1438');
  });

  it('remembers a choice on this browser, and still switches when storage is blocked', () => {
    chooseTheme('dark');
    expect(storedTheme()).toBe('dark');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => chooseTheme('light')).not.toThrow();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(storedTheme()).toBeNull();
    vi.restoreAllMocks();
  });

  it('ignores a stored value that is not a theme', () => {
    window.localStorage.setItem(THEME_KEY, 'purple');
    expect(storedTheme()).toBeNull();
  });
});

describe('the script that runs before the page paints', () => {
  const run = () => new Function(THEME_SCRIPT)();

  it('goes dark on a dark device, and light on a light one', () => {
    device(true);
    run();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    document.documentElement.classList.remove('dark');
    device(false);
    run();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('lets a remembered choice beat the device, either way', () => {
    device(true);
    window.localStorage.setItem(THEME_KEY, 'light');
    run();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    device(false);
    window.localStorage.setItem(THEME_KEY, 'dark');
    run();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('does not break the page when storage is blocked', () => {
    device(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(run).not.toThrow();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    vi.restoreAllMocks();
  });
});
