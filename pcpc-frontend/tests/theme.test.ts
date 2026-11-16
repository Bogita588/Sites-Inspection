import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { applyTheme, chooseTheme, storedTheme, THEME_KEY, THEME_SCRIPT } from '@/lib/theme';

const device = (dark: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: dark && query.includes('dark'), addEventListener: vi.fn(), removeEventListener: vi.fn() }));

beforeEach(() => {
  document.documentElement.classList.remove('dark');
  window.localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('light and dark', () => {
  it('has no choice stored until the person makes one', () => {
    expect(storedTheme()).toBeNull();
    chooseTheme('dark');
    expect(storedTheme()).toBe('dark');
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

  it('stays light on a dark device when nobody has chosen dark', () => {
    device(true);
    run();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('goes dark only when the browser remembers dark, whatever the device says', () => {
    device(false);
    window.localStorage.setItem(THEME_KEY, 'dark');
    run();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('stays light when the remembered choice is light, or is not a theme', () => {
    device(true);
    window.localStorage.setItem(THEME_KEY, 'light');
    run();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    window.localStorage.setItem(THEME_KEY, 'purple');
    run();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('does not break the page when storage is blocked', () => {
    device(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(run).not.toThrow();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    vi.restoreAllMocks();
  });
});
