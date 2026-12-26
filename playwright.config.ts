import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testIgnore: /prod-smoke\.spec\.ts/,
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
    ...(process.env.PW_TIMEZONE_ID ? { timezoneId: process.env.PW_TIMEZONE_ID } : {}),
    ...(process.env.PW_LOCALE ? { locale: process.env.PW_LOCALE } : {}),
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      testMatch: /cross-browser\.spec\.ts/,
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      testMatch: /cross-browser\.spec\.ts/,
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: [
    {
      command: 'npx tsx src/server.ts',
      cwd: './server',
      url: 'http://127.0.0.1:5000/api/v1/health',
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: '5000',
        CLIENT_URL: 'http://localhost:5173',
        DATABASE_URL:
          process.env.DATABASE_URL ||
          'postgresql://agree2met:agree2met_dev_pass@localhost:5433/agree2met_test?schema=public',
        REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379/1',
        REDIS_KEY_PREFIX: process.env.REDIS_KEY_PREFIX || 'agree2met_test',
        STORAGE_BUCKET: process.env.STORAGE_BUCKET || 'agree2met-test',
        AI_PROVIDER: 'fake',
        AI_MODEL: 'fake-e2e-model',
        RATE_LIMIT_MAX: '2000',
        REGISTRATION_MODE: process.env.REGISTRATION_MODE || 'open',
        OPS_TOKEN: process.env.OPS_TOKEN || 'agree2met_e2e_test_only_ops_token_min_32_chars',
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
        VITE_APP_MODE: 'real',
        VITE_API_BASE_URL: 'http://localhost:5000/api/v1',
      },
    },
  ],
});
