import { defineConfig } from '@playwright/test';

/**
 * Phone and tablet screen checks (`pnpm e2e`). They run the real pages in a real browser at four widths, with the server's answers
 * faked, and fail when anything is wider than the screen. First time on a computer: `pnpm exec playwright install chromium`.
 * PW_CHROME can point at an installed Chrome instead.
 */
const WIDTHS = [
  { name: 'phone-360', width: 360, height: 740 },
  { name: 'phone-390', width: 390, height: 844 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'tablet-820', width: 820, height: 1180 },
];

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/results',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3100',
    hasTouch: true,
    ...(process.env.PW_CHROME ? { launchOptions: { executablePath: process.env.PW_CHROME } } : {}),
  },
  projects: WIDTHS.map(({ name, width, height }) => ({ name, use: { viewport: { width, height } } })),
  webServer: {
    command: 'pnpm exec next dev -p 3100',
    url: 'http://localhost:3100/login',
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
