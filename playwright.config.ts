import { defineConfig, devices } from "@playwright/test";

// Port 5173 matches APP_URL in .dev.vars, which Better Auth uses for its trusted-origin (CSRF) check.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: "http://localhost:5173", trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: {
    command: "npm run build && npx vite preview --port 5173 --strictPort",
    url: "http://localhost:5173/api/config",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
