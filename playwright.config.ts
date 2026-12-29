import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  workers: 1,
  timeout: 40000,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    channel: process.env.CI ? 'chromium' : 'chrome',
    viewport: { width: 1360, height: 960 },
  },
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
  },
})
