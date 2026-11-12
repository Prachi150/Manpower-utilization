import { defineConfig } from '@playwright/test';

// Tests the static build (run `npm run build` first) on its own port, so the dev server on 8426 is untouched.
const PORT = 8435;

export default defineConfig({
  testDir: './src/tests',
  outputDir: './test-results',
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 900 },
    // LG's users are in India.
    timezoneId: 'Asia/Kolkata',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node scripts/serve-static.mjs out',
    env: { PORT: String(PORT), HOST: '127.0.0.1' },
    port: PORT,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
