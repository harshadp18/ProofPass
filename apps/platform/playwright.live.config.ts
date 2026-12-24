/**
 * The tests of delivery, M1, documents, extension and Demo Cinema on the deployed apps, in real
 * browsers. They issue demo credentials, so reset the demo afterwards; only `navigation`, `portals` and `csp`
 * leave nothing behind. Passwords come from the environment and are never printed:
 *   $p = "$env:USERPROFILE/.proofpass/prod"
 *   node --env-file=$p/college.env --env-file=$p/platform.env ./node_modules/@playwright/test/cli.js test -c playwright.live.config.ts
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { defineConfig, devices } from "@playwright/test";

const vars = process.env;
vars.E2E_PLATFORM = "https://proofpass-platform.vercel.app";
vars.E2E_ISSUER = "https://proofpass-college-demo.vercel.app";
vars.E2E_BRIDGE = "https://proofpass-bridge.vercel.app";
vars.E2E_PARTNER = "https://democinema-proofpass.vercel.app";
vars.E2E_EXTENSION_DIR = "../extension/dist-live";
vars.E2E_ISSUER_PASSWORD ??= vars.SEED_ISSUER_ADMIN_PASSWORD;
vars.E2E_ADMIN_PASSWORD ??= vars.SEED_PLATFORM_ADMIN_PASSWORD;
// The bridge uses the same variable name as the college, so its file is read apart.
vars.E2E_BRIDGE_PASSWORD ??= parseEnv(
  readFileSync(resolve(homedir(), ".proofpass/prod/bridge.env"), "utf8"),
).SEED_ISSUER_ADMIN_PASSWORD;
vars.E2E_VERIFIER_PASSWORD ??= vars.SEED_VERIFIER_PASSWORD;
vars.E2E_STUDENT_PASSWORD ??= vars.SEED_STUDENT_PASSWORD;

export default defineConfig({
  testDir: "./test/e2e",
  testMatch: ["delivery", "m1", "csp", "extension", "documents", "scan", "partner", "navigation", "portals"].map((f) => `${f}.spec.ts`),
  // The test page of TE-16 does not exist outside E2E runs; TE-20 reads the test database.
  grepInvert: /TE-16|TE-20/,
  workers: 1,
  timeout: 150_000,
  expect: { timeout: 30_000 },
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: vars.E2E_PLATFORM,
    viewport: { width: 1440, height: 900 },
    actionTimeout: 30_000,
  },
});
