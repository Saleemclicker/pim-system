import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "..", "..");
if (existsSync(resolve(root, ".env"))) process.loadEnvFile(resolve(root, ".env"));

// E2E runs against an isolated SQLite file and its own Next.js port.
process.env.DATABASE_URL = "file:./e2e.db";
const PIM_PORT = 3100;
export const PIM_URL = `http://localhost:${PIM_PORT}`;

export default defineConfig({
  testDir: ".",
  outputDir: "test-results",
  timeout: 90_000,
  expect: { timeout: 15_000, toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: "disabled" } },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  globalSetup: "./support/global-setup.ts",
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFilePath}/{arg}{ext}",
  use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 }, trace: "retain-on-failure" },
  projects: [
    { name: "woo", testMatch: "woo/**/*.spec.ts", use: { baseURL: process.env.WOO_URL ?? "http://localhost:8088" } },
    { name: "pim", testMatch: "pim/**/*.spec.ts", use: { baseURL: PIM_URL } },
  ],
  webServer: process.env.E2E_NO_WEB
    ? undefined
    : {
        command: `npm run dev -w @pim/web -- -p ${PIM_PORT}`,
        cwd: root,
        url: `${PIM_URL}/login`,
        reuseExistingServer: true,
        timeout: 180_000,
        env: { DATABASE_URL: "file:./e2e.db", ADMIN_PASSWORD: "e2e-pass" },
      },
});
