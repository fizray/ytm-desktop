import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  timeout: 60000,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:34115",
    viewport: { width: 1440, height: 940 },
    screenshot: "only-on-failure",
  },
  reporter: "list",
  outputDir: "../artifacts/playwright",
});
