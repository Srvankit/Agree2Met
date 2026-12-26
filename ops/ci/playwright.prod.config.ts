import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const repoRoot = path.resolve(__dirname, '..', '..');

export default defineConfig({
  testDir: path.join(repoRoot, 'e2e'),
  testMatch: /prod-smoke\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: {
    timeout: 20_000,
  },
  outputDir: path.join(repoRoot, 'e2e', 'artifacts', 'prod-smoke-results'),
  reporter: [['list']],
  use: {
    baseURL: process.env.PROD_APP_URL || 'https://app.agree2met.localhost',
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    headless: true,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
