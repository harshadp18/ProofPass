/** Trust anchors of the bridge; read once, and at startup (SPEC §5.14.5). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  loadAadhaarAnchors,
  loadPdfRoots,
  loadQrIssuers,
  type PdfRoot,
  type QrIssuer,
  type TrustAnchor,
} from "@proofpass/attest";
import { env } from "@/env";

/** `next.config.ts` adds this folder to the files of the deployment. */
const CERTS = resolve(process.cwd(), "../../packages/attest/certs");

const read = (path: string) => readFileSync(resolve(CERTS, path));

let cached: TrustAnchor[] | undefined;
let cachedRoots: PdfRoot[] | undefined;
let cachedQrIssuers: QrIssuer[] | undefined;

/** The test key is trusted only with `DEMO_MODE=true` and `AADHAAR_TRUST_TEST_KEY=true` (D-30). */
export const aadhaarAnchors = (): TrustAnchor[] =>
  (cached ??= loadAadhaarAnchors(read, {
    trustTestKey: env().DEMO_MODE && env().AADHAAR_TRUST_TEST_KEY,
  }));

/** The demo root is trusted only with `DEMO_MODE=true` and `MARKSHEET_TRUST_DEMO_CA=true`. */
export const pdfRoots = (): PdfRoot[] =>
  (cachedRoots ??= loadPdfRoots(read, {
    trustDemoCa: env().DEMO_MODE && env().MARKSHEET_TRUST_DEMO_CA,
  }));

/** Keys of signed QR codes on marksheets; the demo key follows the same rule as the demo root. */
export const qrIssuers = (): QrIssuer[] =>
  (cachedQrIssuers ??= loadQrIssuers(read, {
    trustDemoCa: env().DEMO_MODE && env().MARKSHEET_TRUST_DEMO_CA,
  }));

/** Tests only. */
export const resetAnchors = () => {
  cached = undefined;
  cachedRoots = undefined;
  cachedQrIssuers = undefined;
};
