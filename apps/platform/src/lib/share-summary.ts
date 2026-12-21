import { CLAIM_LABELS } from "./types.ts";
import type { ClaimKey } from "./types.ts";

/**
 * Formats the live disclosure summary shown inside Wallet ConsentScreen.
 * Never exposes raw claim values or birthdates.
 */
export function buildShareSummary(
  requiredClaims: ClaimKey[],
  selectedOptionalClaims: ClaimKey[],
): string {
  const unique: ClaimKey[] = [];
  for (const key of [...requiredClaims, ...selectedOptionalClaims]) {
    if (!unique.includes(key)) unique.push(key);
  }

  const count = unique.length;
  if (count === 0) {
    return "You will share 0 items: nothing selected";
  }
  const labels = unique.map((key) => CLAIM_LABELS[key]).join(", ");
  return `You will share ${count} ${count === 1 ? "item" : "items"}: ${labels}`;
}

export function formatDisclosedValue(key: ClaimKey | string, value: unknown): string {
  if (key === "ageOver18") return value === true ? "Yes (18 or older)" : "No (under 18)";
  if (key === "ageOver21") return value === true ? "Yes (21 or older)" : "No (under 21)";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

export function isPunycodeDomain(domain: string): boolean {
  return domain.toLowerCase().includes("xn--");
}
