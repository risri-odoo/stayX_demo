import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  retries: 0,
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:5173',
    channel: process.env.CI ? undefined : 'chrome',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'iphone-17-pro-canvas',
      use: {
        browserName: 'chromium',
        viewport: { width: 402, height: 874 },
        hasTouch: true,
        isMobile: true,
      },
    },
    {
      name: 'android-mobile',
      use: {
        browserName: 'chromium',
        viewport: { width: 412, height: 915 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
});
