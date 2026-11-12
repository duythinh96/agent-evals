import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:4311",
    channel: process.env.EVAL_BROWSER_CHANNEL ?? "chrome",
    headless: true,
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run start",
    port: 4311,
    reuseExistingServer: false,
    env: {
      EVAL_PORT: "4311",
      EVAL_DATA_DIR: `/private/tmp/agent-evals-e2e-${Date.now()}`,
    },
  },
  timeout: 30000,
});
