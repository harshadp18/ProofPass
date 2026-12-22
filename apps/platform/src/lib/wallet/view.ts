import { CLAIM_LABELS, VCT_DISPLAY_NAMES, VCTS_BY_KIND } from "@proofpass/core/vct";
import type { VaultCredential } from "./vault";

export const claimLabel = (name: string): string => CLAIM_LABELS[name] ?? name;
export const hostOf = (origin: string): string => new URL(origin).host;

export const SOURCE_LABELS: Record<VaultCredential["source"], string> = {
  DIGITAL_OFFER: "Digital",
  DIRECT_OFFER: "Sent to wallet",
  PAPER: "Paper",
  DOCUMENT_BRIDGE: "Checked document",
};

/** D-28: shown wherever a checked document or its result appears. */
export const DOCUMENT_ASSURANCE =
  "Document cryptographically authentic; holder biometric/OTP binding on roadmap";

/** What the credential screens show. */
export const credentialView = (c: VaultCredential) => ({
  ...c,
  title: VCT_DISPLAY_NAMES[c.vct],
  issuerOrigin: hostOf(c.iss),
  issuerKind: Object.entries(VCTS_BY_KIND).find(([, vcts]) =>
    (vcts as readonly string[]).includes(c.vct),
  )![0],
});
