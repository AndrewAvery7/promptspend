import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/**
 * A short run in WebKit (Safari's engine) and Firefox: `npm run test:browsers`.
 *
 * Apart from the main config so its count and its time stay out of the gate
 * that prices are published through (`.github/workflows/browsers.yml`).
 */
export default defineConfig({
  ...base,
  testDir: './tests/browsers',
  projects: [
    { name: 'safari', use: devices['Desktop Safari'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
  ],
});
