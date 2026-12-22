import type { VerificationCode } from "@proofpass/core";
import type { StoredCheck } from "@/db/schema";

/** Checks shown to the verifier (SPEC §9.11). */
export const CHECK_LABELS = {
  signature: "Issuer signature",
  issuer: "Issuer registered on Base Sepolia",
  key: "Signing key authorised",
  holder: "Holder key proof",
  request: "One-time request, correct verifier",
  validity: "Within validity dates",
  status: "Not revoked or suspended",
  policy: "Only requested information",
} as const;
type CheckId = keyof typeof CHECK_LABELS;
const IDS = Object.keys(CHECK_LABELS) as CheckId[];

const STATUS_FAILURES: readonly VerificationCode[] = [
  "STATUS_URI_NOT_ALLOWED",
  "BAD_STATUS_LIST",
  "CREDENTIAL_REVOKED",
  "CREDENTIAL_SUSPENDED",
];

/** A result is stored only after steps 1 to 17 passed, so only the last two checks can differ. */
export function checksForFinal(code: VerificationCode): StoredCheck[] {
  const statusFailed = STATUS_FAILURES.includes(code);
  return IDS.map((id) => ({
    id,
    passed:
      id === "status"
        ? !statusFailed
        : id === "policy"
          ? statusFailed
            ? null
            : code !== "UNREQUESTED_DISCLOSURE"
          : true,
  }));
}

export const withLabels = (checks: StoredCheck[] | null) =>
  IDS.map((id) => ({
    id,
    label: CHECK_LABELS[id],
    passed: checks?.find((c) => c.id === id)?.passed ?? null,
  }));
