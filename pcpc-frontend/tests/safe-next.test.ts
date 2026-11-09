import { describe, expect, it } from 'vitest';

import { safeNext } from '@/lib/safe-next';

describe('safeNext', () => {
  it('allows paths inside the app', () => {
    expect(safeNext('/projects/abc/team')).toBe('/projects/abc/team');
    expect(safeNext('/projects?x=1')).toBe('/projects?x=1');
  });

  it('refuses anything that could leave the site', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', 'projects']) {
      expect(safeNext(bad), bad).toBe('/projects');
    }
  });

  it('never bounces back to the sign-in page', () => {
    expect(safeNext('/login')).toBe('/projects');
    expect(safeNext('/login?next=/x')).toBe('/projects');
    expect(safeNext(null)).toBe('/projects');
  });
});
