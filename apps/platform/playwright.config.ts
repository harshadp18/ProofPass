/**
 * E2E tests (SPEC §12.4): both apps with real APIs, a local Hardhat chain and a throw-away database.
 * They use `next dev`, because `safeFetch` accepts http://localhost only outside production (DV-34).
 * Do not run them together with `test:int`: both use the same test database.
 */
import { execFileSync } from "node:child_process";
import { defineConfig, devices } from "@playwright/test";
import { BRIDGE, bridgeEnv, ISSUER, issuerEnv, PARTNER, partnerEnv, PLATFORM, platformEnv } from "./test/e2e/env";

const server = (cwd: string, origin: string, env: Record<string, string>, ready = "/icons/user.png", distDir = ".next-e2e") => ({
  command: `node ./node_modules/next/dist/bin/next dev -p ${new URL(origin).port}`,
  cwd,
  url: `${origin}${ready}`,
  env: { ...env, NODE_ENV: "development", NEXT_DIST_DIR: distDir },
  timeout: 120_000,
  stderr: "ignore" as const,
  // The apps log one JSON line per event, without secrets.
  stdout: process.env.E2E_LOG ? ("pipe" as const) : ("ignore" as const),
});

// `next dev` is started without the script of `pnpm dev`.
execFileSync(process.execPath, ["scripts/copy-ocr.mjs"]);

export default defineConfig({
  testDir: "./test/e2e",
  globalSetup: "./test/e2e/global-setup.ts",
  // The files use different members and wallets, so they may run side by side.
  workers: 2,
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
  projects: [
    { name: "chromium" },
    // Two devices with one wallet, in the engine of the iPhone. It needs `playwright install webkit`.
    { name: "webkit", testMatch: "wallet-sync.spec.ts", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: [
    server(".", PLATFORM, platformEnv()),
    server("../issuer", ISSUER, issuerEnv()),
    // The same app as the college, so it needs its own build folder.
    server("../issuer", BRIDGE, bridgeEnv(), "/icons/user.png", ".next-e2e-bridge"),
    server("../partner", PARTNER, partnerEnv(), "/"),
  ],
});
