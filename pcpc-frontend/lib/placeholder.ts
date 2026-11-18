import { thumbHashToDataURL } from 'thumbhash';

const cache = new Map<string, string | null>();

/** The blurred preview a photo shows while it loads, from its ThumbHash (about 25 bytes). Null when there is none or it cannot be read. */
export function placeholderImage(hash: string | null | undefined): string | null {
  if (!hash) return null;
  if (cache.has(hash)) return cache.get(hash) ?? null;
  let url: string | null = null;
  try {
    const bytes = Uint8Array.from(atob(hash), (char) => char.charCodeAt(0));
    url = thumbHashToDataURL(bytes);
  } catch {
    url = null;
  }
  cache.set(hash, url);
  return url;
}

/** The style that shows the preview behind a photo that is still loading. */
export function placeholderStyle(hash: string | null | undefined): { backgroundImage: string; backgroundSize: string } | undefined {
  const url = placeholderImage(hash);
  return url ? { backgroundImage: `url(${url})`, backgroundSize: '100% 100%' } : undefined;
}
