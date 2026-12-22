/**
 * E2E tests (SPEC §12.4): both apps with real APIs, a local Hardhat chain and a throw-away database.
 * They use `next dev`, because `safeFetch` accepts http://localhost only outside production (DV-34).
 * Do not run them together with `test:int`: both use the same test database.
 */
import { defineConfig, devices } from "@playwright/test";
import { ISSUER, issuerEnv, PLATFORM, platformEnv } from "./test/e2e/env";

const server = (cwd: string, origin: string, env: Record<string, string>) => ({
  command: `node ./node_modules/next/dist/bin/next dev -p ${new URL(origin).port}`,
  cwd,
  url: `${origin}/icons/user.png`,
  env: { ...env, NODE_ENV: "development", NEXT_DIST_DIR: ".next-e2e" },
  timeout: 120_000,
});

export default defineConfig({
  testDir: "./test/e2e",
  globalSetup: "./test/e2e/global-setup.ts",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 30_000 },
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: PLATFORM,
    viewport: { width: 1440, height: 900 },
    actionTimeout: 20_000,
    screenshot: "only-on-failure",
  },
  webServer: [
    server(".", PLATFORM, platformEnv()),
    server("../issuer", ISSUER, issuerEnv()),
  ],
});
