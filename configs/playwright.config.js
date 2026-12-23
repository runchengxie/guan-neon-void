import { defineConfig, devices } from '@playwright/test';

// Keep CI reproducible. Local runs can exercise the hardware-only lens and bloom.
const graphicsArgs =
  process.env.NEON_VOID_TEST_GPU === '1' ? ['--enable-gpu'] : ['--use-angle=swiftshader'];

export default defineConfig({
  testDir: '../tests/e2e',
  outputDir: '../test-results',
  timeout: 35_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['line'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    launchOptions: {
      args: graphicsArgs,
    },
  },
  webServer: {
    cwd: process.cwd(),
    command: 'npm run dev -- --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
