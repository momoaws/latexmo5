import { defineConfig } from "@playwright/test";

/** Started by e2e/run.mjs, which brings up the database and the app first. */
export default defineConfig({
  testDir: ".",
  outputDir: "results",
  fullyParallel: true,
  workers: 2,
  forbidOnly: Boolean(process.env["CI"]),
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: process.env["CI"] ? [["list"], ["github"]] : "list",
  use: {
    baseURL: process.env["E2E_URL"],
    locale: "de-DE",
    viewport: { width: 1440, height: 900 },
    // The offline copy of the app would answer instead of the server under test.
    serviceWorkers: "block",
    actionTimeout: 15_000,
    screenshot: "only-on-failure",
  },
});
