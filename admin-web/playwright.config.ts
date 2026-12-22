import { defineConfig } from "@playwright/test";
export default defineConfig({
  use: { baseURL: "http://localhost:5173", channel: "chrome" },
  timeout: 60000,
  workers: 1,
  outputDir: "test-results",
});
