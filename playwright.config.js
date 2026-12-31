import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/electron',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  // Packaged Image Editor journeys must load their own renderer and resources offline.
  webServer: process.env.GBA_IMAGE_EXECUTABLE ? undefined : {
    command: 'yarn build:main && yarn workspace @gba-studio/frontend dev --host 127.0.0.1',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
