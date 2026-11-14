'use client';

import { useEffect, useSyncExternalStore } from 'react';

import { Icon } from '@/components/ui/Icon';
import { applyTheme, chooseTheme, deviceTheme, isDark, storedTheme } from '@/lib/theme';

// The page's own class is the source of truth, so the button always shows what the page is doing.
function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

/** Switches between light and dark. Follows the device until the person chooses. */
export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);

  // While nobody has chosen, a change in the device's setting (for example at sunset) is followed.
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!query) return;
    const follow = () => {
      if (!storedTheme()) applyTheme(deviceTheme());
    };
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, []);

  return (
    <button type="button" title="Dark mode" aria-pressed={dark} onClick={() => chooseTheme(dark ? 'light' : 'dark')} className="pcpc-nav-item w-full md:justify-center lg:justify-start">
      <Icon name="moon" />
      <span className="md:sr-only lg:not-sr-only">Dark mode</span>
      <span aria-hidden="true" className="ml-auto text-2xs font-bold uppercase opacity-70 md:hidden lg:inline">{dark ? 'On' : 'Off'}</span>
    </button>
  );
}
