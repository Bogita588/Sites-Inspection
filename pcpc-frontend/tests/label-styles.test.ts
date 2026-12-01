import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('app/globals.css', 'utf8');
const theme = readFileSync('app/pcpc-theme.css', 'utf8');
const rule = (selector: string) => css.match(new RegExp(`${selector.replace(/[.>]/g, '\\$&')}\\s*[,{][^}]*\\}`))?.[0] ?? '';

describe('labels and headings stay easy to read', () => {
  it('shows labels in sentence case at 13px or more, not in tiny capitals', () => {
    const eyebrow = rule('.pcpc-eyebrow');
    expect(eyebrow).not.toMatch(/uppercase/);
    expect(eyebrow).toMatch(/font-size:\s*0\.875rem/);
  });
  it('makes labels around form fields darker and 15px', () => {
    expect(css).toMatch(/label > \.pcpc-eyebrow,\s*\.pcpc-label\s*\{[^}]*font-size:\s*0\.9375rem[^}]*var\(--foreground\)/);
  });
  it('keeps the smallest text at 12px', () => {
    expect(theme).toMatch(/--text-2xs:\s*0\.75rem/);
  });
});
