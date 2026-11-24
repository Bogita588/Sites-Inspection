import { expect, test, type Page } from '@playwright/test';

import { fakeServer } from './fake-server';

/**
 * Anything whose right edge is past the screen is cut off, because the page hides sideways overflow instead of scrolling.
 * Parts that scroll on their own (a table in a box, a row of chips) are not a fault, so anything inside one is skipped.
 */
async function cutOff(page: Page) {
  return page.evaluate(() => {
    const screenWidth = document.documentElement.clientWidth;
    const scrolls = (node: Element) => {
      for (let parent = node.parentElement; parent && parent !== document.body && parent !== document.documentElement; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (/(auto|scroll)/.test(style.overflowX) && parent.scrollWidth > parent.clientWidth) return true;
      }
      return false;
    };
    const found: string[] = [];
    for (const node of document.querySelectorAll('main *, header *, nav *')) {
      const box = node.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const style = getComputedStyle(node);
      if (style.position === 'fixed' || style.visibility === 'hidden') continue;
      if (box.right > screenWidth + 1 && !scrolls(node)) {
        found.push(`${node.tagName.toLowerCase()}${node.className && typeof node.className === 'string' ? '.' + node.className.split(' ').slice(0, 3).join('.') : ''} reaches ${Math.round(box.right)} on a ${screenWidth} wide screen`);
      }
    }
    return found.slice(0, 8);
  });
}

const PAGES: { name: string; path: string; signedIn?: boolean; ready: RegExp }[] = [
  { name: 'sign in', path: '/login', signedIn: false, ready: /sign in/i },
  { name: 'first page', path: '/projects', ready: /schedule/i },
  { name: 'calendar', path: '/calendar', ready: /calendar/i },
];

for (const entry of PAGES) {
  test(`${entry.name} is not cut off`, async ({ page }, info) => {
    await fakeServer(page, entry.signedIn === undefined ? {} : { signedIn: entry.signedIn });
    await page.goto(entry.path);
    await expect(page.getByText(entry.ready).first()).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: `e2e/results/${info.project.name}-${entry.name.replace(/\s/g, '-')}.png`, fullPage: true });
    expect(await cutOff(page)).toEqual([]);
  });
}
