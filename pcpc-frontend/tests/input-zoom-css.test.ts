import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8').replace(/\/\*[^]*?\*\//g, '');

/** The stylesheet with every `@layer name { ... }` block removed, leaving only unlayered rules. */
function unlayered(source: string): string {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const at = source.indexOf('@layer', i);
    if (at === -1) return out + source.slice(i);
    out += source.slice(i, at);
    let depth = 0;
    let j = source.indexOf('{', at);
    if (j === -1) return out;
    for (; j < source.length; j++) {
      if (source[j] === '{') depth++;
      if (source[j] === '}' && --depth === 0) break;
    }
    i = j + 1;
  }
  return out;
}

describe('no zoom on iPhone and iPad', () => {
  it('sets fields to 16px outside every layer, so .pcpc-input and text-xs cannot shrink them', () => {
    const rule = unlayered(css);
    expect(rule).toMatch(/@media \(pointer: coarse\)\s*{[^]*font-size:\s*1rem/);
    expect(rule).toMatch(/textarea,\s*select/);
  });

  it('no longer relies on the old width-limited rule in the base layer', () => {
    expect(css).not.toMatch(/\.pcpc-input, select, textarea \{ font-size: 1rem; \}/);
  });

  it('lets button labels wrap on phones', () => {
    expect(css).toMatch(/\.pcpc-btn \{ white-space: normal;/);
  });

  it('keeps every grid to the screen width on a phone, so long one-line text truncates instead of being cut off', () => {
    expect(css).toMatch(/\.grid \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  });
});
