import { defineConfig, devices } from '@playwright/test';
const port = process.env.PLAYWRIGHT_WEB_PORT || '5173';
const url = `http://localhost:${port}`;
const mapsFixtureKey = 'leaseguard-playwright-maps-fixture';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  expect: { timeout: 15000 },
  retries: 0,
  timeout: 30000,
  use: { baseURL: url, trace: 'off' },
  webServer: {
    command: `npm run web -- --port ${port}`,
    url,
    reuseExistingServer: false,
    env: {
      VITE_API_BASE_URL: `${url}/api`,
      VITE_GOOGLE_MAPS_KEY: mapsFixtureKey,
    },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
          ],
        },
      },
    },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
