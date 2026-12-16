import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against the production build served by the real
 * backend (port 5184), with TMDB replaced by a local stand-in (port 5199) so
 * results do not depend on a token or on today's catalogue. Book sources are
 * mocked per test where needed (see e2e/support.ts).
 */
const PORT = 5184;
const FAKE_TMDB = 5199;

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // Run with `npx playwright test --project=firefox` (or webkit) after
    // `npx playwright install firefox webkit`.
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: [
    {
      command: 'tsx e2e/fixtures/fake-tmdb.ts',
      url: `http://127.0.0.1:${FAKE_TMDB}/genre/movie/list`,
      env: { PORT: String(FAKE_TMDB) },
      reuseExistingServer: false,
      ignoreHTTPSErrors: true,
    },
    {
      command: 'npm run build && tsx server/src/index.ts',
      url: `http://127.0.0.1:${PORT}/api/health`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        FABLEFRAME_PORT: String(PORT),
        TMDB_READ_TOKEN: 'test-token',
        TMDB_API_BASE: `http://127.0.0.1:${FAKE_TMDB}`,
        GOOGLE_BOOKS_API_KEY: '',
        // Separate from the app's own cache; OCR models are downloaded here once.
        FABLEFRAME_CACHE_DIR: '.cache/e2e',
      },
    },
  ],
});
