import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './pwa-tests',
  workers: 2,
  timeout: 30000,
  use: { baseURL: 'http://localhost:4174', trace: 'off' },
  webServer: {
    command: 'npm run preview:web -- --port 4174',
    url: 'http://localhost:4174',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
