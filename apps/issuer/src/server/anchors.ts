/** Trust anchors of the bridge; read once, and at startup (SPEC §5.14.5). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadAadhaarAnchors, type TrustAnchor } from "@proofpass/attest";
import { env } from "@/env";

/** `next.config.ts` adds this folder to the files of the deployment. */
const CERTS = resolve(process.cwd(), "../../packages/attest/certs");

let cached: TrustAnchor[] | undefined;

/** The test key is trusted only with `DEMO_MODE=true` and `AADHAAR_TRUST_TEST_KEY=true` (D-30). */
export const aadhaarAnchors = (): TrustAnchor[] =>
  (cached ??= loadAadhaarAnchors((path) => readFileSync(resolve(CERTS, path)), {
    trustTestKey: env().DEMO_MODE && env().AADHAAR_TRUST_TEST_KEY,
  }));

/** Tests only. */
export const resetAnchors = () => {
  cached = undefined;
};
