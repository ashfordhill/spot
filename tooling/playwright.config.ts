import { defineConfig, devices } from "@playwright/test";

/*
 * The end-to-end tests: one hub (4501) and two desks, Ash (4512) and Bob (4513), started through
 * tools/demo.mjs with temporary homes and the scripted agent (apps/web/e2e/global-setup.ts). The
 * specs share them, so they run one at a time, in order.
 */
export default defineConfig({
  testDir: "../apps/web/e2e",
  outputDir: "../test-results",
  globalSetup: "../apps/web/e2e/global-setup.ts",
  globalTeardown: "../apps/web/e2e/global-teardown.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
});
