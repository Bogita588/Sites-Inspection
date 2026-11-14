import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// Reads the dark palette straight from the stylesheet and checks that what people read and press is legible on charcoal:
// 4.5:1 for text, 3:1 for icons, form edges and focus rings (WCAG AA).
const css = readFileSync(join(process.cwd(), 'app/pcpc-theme.css'), 'utf8');
const block = css.slice(css.indexOf('  .dark {'), css.indexOf('\n  }\n', css.indexOf('  .dark {')));
const light = css.slice(css.indexOf('  :root {'), css.indexOf('  .dark {'));
// A token the dark palette does not set keeps its light value (for example white text on the red button).
const token = (name: string): string => {
  const find = (source: string) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(source);
  const match = find(block) ?? find(light);
  if (!match) throw new Error(`--${name} is not a plain colour in the dark palette`);
  return match[1]!;
};

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
const ratio = (a: string, b: string): number => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
};

const TEXT: [string, string][] = [
  ['foreground', 'background'], ['foreground', 'card'], ['foreground', 'sunken'], ['card-foreground', 'card'], ['popover-foreground', 'popover'],
  ['muted-foreground', 'background'], ['muted-foreground', 'card'], ['muted-foreground', 'sunken'], ['muted-foreground', 'muted'],
  ['primary-foreground', 'primary'], ['primary-foreground', 'primary-hover'], ['secondary-foreground', 'secondary'], ['accent-foreground', 'accent'],
  ['sidebar-foreground', 'sidebar'], ['sidebar-foreground', 'sidebar-accent'], ['destructive-foreground', 'destructive'], ['attention-foreground', 'attention'],
  ['primary', 'background'], ['primary', 'card'], // links and teal text sit on the page and on cards
  ['success', 'card'], ['warning', 'card'], ['danger', 'card'], ['info', 'card'], ['attention', 'card'],
];
const GRAPHICS: [string, string][] = [['input', 'card'], ['input', 'background'], ['ring', 'background'], ['ring', 'card'], ['attention', 'sidebar'], ['primary', 'sidebar']];

describe('the dark palette', () => {
  it('has a charcoal page, with no hint of blue', () => {
    // The page is charcoal. The cards on it are navy (the sign-in page's pairing), so they only have to be dark, not neutral.
    expect(luminance(token('card')), 'card').toBeLessThan(0.05);
    for (const name of ['background', 'sunken']) {
      const hex = token(name);
      expect(luminance(hex), name).toBeLessThan(0.03);
      const [r, g, b] = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)) as [number, number, number];
      expect(b - r, name).toBeLessThanOrEqual(8);
      expect(g, name).toBeGreaterThanOrEqual(r);
    }
  });

  it.each(TEXT)('keeps %s readable on %s (4.5:1)', (foreground, background) => {
    expect(ratio(token(foreground), token(background))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(GRAPHICS)('keeps %s visible against %s (3:1)', (foreground, background) => {
    expect(ratio(token(foreground), token(background))).toBeGreaterThanOrEqual(3);
  });
});
