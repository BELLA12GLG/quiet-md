import { defineConfig, devices } from "@playwright/test";

// Headless and one at a time (workers: 1): no window takes the screen's focus.
// QUIET_INPUT_URL=http://localhost:5190 runs the same tests on another page with the same window.__q
// (L2's editor playground, started on its own).
const url = process.env.QUIET_INPUT_URL;
export default defineConfig({
  testDir: "tests",
  workers: 1,
  fullyParallel: false,
  reporter: [["list"]],
  use: { baseURL: url ?? "http://localhost:5191", headless: true, viewport: { width: 1440, height: 900 } },
  webServer: url ? undefined : { command: "npx vite --port 5191 --strictPort", url: "http://localhost:5191", reuseExistingServer: true, timeout: 60_000 },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } } },
  ],
});
