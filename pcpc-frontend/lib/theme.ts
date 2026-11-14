/**
 * Light or dark. Until someone chooses, the device decides; a choice is remembered on that browser only (never per account). Storage may be
 * blocked (private windows), and then the choice simply lasts until the page is closed. The class is set on <html> before the first paint
 * by THEME_SCRIPT, so a dark device never flashes white.
 */
export type Theme = 'light' | 'dark';

export const THEME_KEY = 'pcpc-theme';
/** The phone's browser bar: the navy of the brand in light mode, charcoal in dark mode. */
export const THEME_COLOR: Record<Theme, string> = { light: '#0e1438', dark: '#1b1d22' };

export function storedTheme(): Theme | null {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

export const deviceTheme = (): Theme => (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

export const isDark = (): boolean => document.documentElement.classList.contains('dark');

export function applyTheme(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.setAttribute('content', THEME_COLOR[theme]);
}

/** A person's own choice: applied now and remembered. */
export function chooseTheme(theme: Theme): void {
  applyTheme(theme);
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Not remembered; it still holds for this visit.
  }
}

/** Runs in <head> before the page paints. Kept as plain text so it needs nothing from the app. */
export const THEME_SCRIPT = `(function(){try{var s=null;try{s=localStorage.getItem('${THEME_KEY}')}catch(e){}var d=s==='dark'||(s!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark')}}catch(e){}})();`;
