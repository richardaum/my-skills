import { defineConfig } from "@playwright/test";

const PORT = 4179;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: Boolean(process.env["CI"]),
  reporter: "list",
  use: { baseURL, channel: "chrome", headless: true, trace: "retain-on-failure" },
  webServer: {
    // Adapt to the framework, with a fixed port.
    command: `pnpm exec vite --port ${PORT} --strictPort`,
    url: baseURL,
    // A server that is already running may belong to another worktree or use real data.
    reuseExistingServer: false,
  },
});
