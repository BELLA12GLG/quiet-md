import { defineConfig, devices } from "@playwright/test";

// Headless and one at a time (workers: 1): no window takes the screen's focus.
export default defineConfig({
  testDir: "tests",
  workers: 1,
  fullyParallel: false,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:5191", headless: true, viewport: { width: 1440, height: 900 } },
  webServer: { command: "npx vite --port 5191 --strictPort", url: "http://localhost:5191", reuseExistingServer: true, timeout: 60_000 },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } } },
  ],
});
