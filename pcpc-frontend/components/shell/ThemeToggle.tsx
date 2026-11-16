'use client';

import { useSyncExternalStore } from 'react';

import { Icon } from '@/components/ui/Icon';
import { chooseTheme, isDark } from '@/lib/theme';

// The page's own class is the source of truth, so the button always shows what the page is doing.
function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

/** Switches between light and dark. The page is light until a person turns dark mode on. */
export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);

  return (
    <button type="button" title="Dark mode" aria-pressed={dark} onClick={() => chooseTheme(dark ? 'light' : 'dark')} className="pcpc-nav-item w-full md:justify-center lg:justify-start">
      <Icon name="moon" />
      <span className="md:sr-only lg:not-sr-only">Dark mode</span>
      <span aria-hidden="true" className="ml-auto text-2xs font-bold uppercase opacity-70 md:hidden lg:inline">{dark ? 'On' : 'Off'}</span>
    </button>
  );
}
