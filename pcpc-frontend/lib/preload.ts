/**
 * Fetches photos quietly ahead of time so they open at once. Each link is fetched at most once per page, and nothing is fetched when the
 * person has asked their device to save data or is on a very slow connection (a site with weak signal should not pay for photos nobody opens).
 */
const done = new Set<string>();

interface NetworkInformation {
  saveData?: boolean;
  effectiveType?: string;
}

function mayPreload(): boolean {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return false;
  const connection = (navigator as Navigator & { connection?: NetworkInformation }).connection;
  if (connection?.saveData) return false;
  return !['slow-2g', '2g'].includes(connection?.effectiveType ?? '');
}

export function preloadImages(urls: ReadonlyArray<string | undefined | null>): void {
  if (!mayPreload()) return;
  for (const url of urls) {
    if (!url || done.has(url)) continue;
    done.add(url);
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
  }
}

/** Forgets what was fetched (for tests). */
export function resetPreloaded(): void {
  done.clear();
}
