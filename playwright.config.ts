import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against a real app and a real database.
 *
 * Start the app first (or let Playwright start it) with the same DATABASE_URL the tests use,
 * because the tests create and delete their own user:
 *
 *   npm run start          # in another terminal, with .env loaded
 *   npm run test:e2e
 *
 * Set E2E_BASE_URL to test another host. The default is the local dev server.
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    locale: "tr-TR",
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run start",
    url: `${baseURL}/api/health`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
