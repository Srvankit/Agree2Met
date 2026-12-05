import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: {
    timeout: 15_000,
  },
  outputDir: 'e2e/artifacts/test-results',
  reporter: [['list'], ['html', { outputFolder: 'e2e/artifacts/html-report', open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on',
    screenshot: 'on',
    video: 'off',
    headless: true,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'npx tsx src/server.ts',
      cwd: './server',
      url: 'http://127.0.0.1:5000/api/v1/health',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        PORT: '5000',
        CLIENT_URL: 'http://localhost:5173',
        AI_PROVIDER: 'fake',
        AI_MODEL: 'fake-e2e-model',
        RATE_LIMIT_MAX: '2000',
      },
    },
    {
      command: 'npx vite --port 5173',
      cwd: './client',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        ...process.env,
        VITE_USE_MOCK: 'false',
        VITE_API_BASE_URL: 'http://localhost:5000/api/v1',
      },
    },
  ],
});
