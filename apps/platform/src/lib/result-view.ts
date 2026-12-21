import type { CheckRow, Outcome } from "./types";

export interface OutcomeMeta {
  word: string;
  tone: "ok" | "warn" | "bad" | "neutral";
  headline: string;
}

export function getOutcomeMeta(outcome: Outcome): OutcomeMeta {
  switch (outcome) {
    case "VERIFIED":
      return {
        word: "VERIFIED",
        tone: "ok",
        headline: "Proof verified",
      };
    case "INCOMPLETE":
      return {
        word: "INCOMPLETE",
        tone: "warn",
        headline: "Missing required information",
      };
    case "EXPIRED":
      return {
        word: "EXPIRED",
        tone: "warn",
        headline: "Credential expired",
      };
    case "REJECTED":
      return {
        word: "REJECTED",
        tone: "bad",
        headline: "Verification rejected",
      };
    case "CANCELLED":
      return {
        word: "CANCELLED",
        tone: "neutral",
        headline: "Request cancelled",
      };
    case "REQUEST_EXPIRED":
      return {
        word: "REQUEST EXPIRED",
        tone: "neutral",
        headline: "Request expired before response",
      };
    case "DECLINED":
      return {
        word: "DECLINED",
        tone: "neutral",
        headline: "Declined by holder",
      };
    case "UNABLE_TO_VERIFY":
      return {
        word: "UNABLE TO VERIFY",
        tone: "bad",
        headline: "Could not reach registry",
      };
  }
}

export const DEFAULT_CHECK_LABELS: string[] = [
  "Issuer signature",
  "Issuer registered on Base Sepolia",
  "Signing key authorised",
  "Holder key proof",
  "One-time request, correct verifier",
  "Within validity dates",
  "Not revoked or suspended",
  "Only requested information",
];

export function buildChecksList(
  failedIndex?: number,
  failedDetail?: string,
  allPassed = true,
): CheckRow[] {
  return DEFAULT_CHECK_LABELS.map((label, i) => {
    const num = String(i + 1).padStart(2, "0");
    if (allPassed || failedIndex === undefined) {
      return { index: num, label, status: "PASSED" };
    }
    if (i < failedIndex) {
      return { index: num, label, status: "PASSED" };
    }
    if (i === failedIndex) {
      return { index: num, label, status: "FAILED", detail: failedDetail };
    }
    return { index: num, label, status: "NOT_REACHED" };
  });
}

export function countPassedChecks(checks: CheckRow[]): string {
  const passed = checks.filter((c) => c.status === "PASSED").length;
  return `${String(passed).padStart(2, "0")} / ${String(checks.length).padStart(2, "0")} PASSED`;
}
