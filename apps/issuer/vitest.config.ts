import { resolve } from "node:path";
import { defineConfig } from "vitest/config";
import { testEnv } from "./test/integration/test-env";

export default defineConfig({
  resolve: { alias: { "@": resolve(import.meta.dirname, "src") } },
  test: {
    env: testEnv(),
    globalSetup: "./test/integration/global-setup.ts",
    // All files share one test database.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
