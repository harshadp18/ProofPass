import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { NextConfig } from "next";

// Local development reads the env file in the repository root. Values that are already set win
// (Vercel, or `node --env-file=../../.env.bridge` for the other issuers).
const rootEnv = resolve(process.cwd(), "../../.env");
if (!process.env.PLATFORM_ORIGIN && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  // The E2E servers run next to `pnpm dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  transpilePackages: ["@proofpass/core", "@proofpass/chain", "@proofpass/attest"],
  // Read at run time by `server/anchors.ts` of the bridge.
  outputFileTracingIncludes: { "/**": ["../../packages/attest/certs/**/*"] },
  images: {
    unoptimized: true,
  },
  headers: async () => [
    {
      // The file names contain a content hash.
      source: "/fonts/:file*.woff2",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    },
  ],
};

export default nextConfig;
