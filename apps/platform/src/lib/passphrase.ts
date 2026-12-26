import type { PassphraseError } from "@proofpass/core";

/** What a person reads when `checkPassphrase` says no. */
export const PASSPHRASE_ERRORS: Record<PassphraseError, string> = {
  TOO_SHORT: "Use at least 12 characters. A short sentence works well.",
  TOO_LONG: "Use 128 characters or fewer.",
  TOO_COMMON: "That passphrase is too common. Try a short personal sentence.",
  TOO_SIMPLE: "Under 16 characters, include at least 3 of: lowercase, uppercase, number, symbol.",
};

const COMMON_PASSWORDS = new Set([
  "password1234",
  "password12345",
  "password123456",
  "123456789012",
  "qwertyuiop12",
  "qwerty123456",
  "letmein12345",
  "welcome12345",
  "admin1234567",
  "passphrase12",
]);

export interface PassphraseCheck {
  valid: boolean;
  error?: string;
  score: 0 | 1 | 2 | 3 | 4;
  label: "TOO SHORT" | "WEAK" | "FAIR" | "GOOD" | "STRONG";
}

export function evaluatePassphrase(value: string): PassphraseCheck {
  if (value.length === 0) {
    return { valid: false, score: 0, label: "TOO SHORT" };
  }
  if (value.length < 12) {
    return {
      valid: false,
      error: "Use at least 12 characters. A short sentence works well.",
      score: 1,
      label: "TOO SHORT",
    };
  }
  if (value.length > 128) {
    return {
      valid: false,
      error: "Use 128 characters or fewer.",
      score: 2,
      label: "WEAK",
    };
  }

  const normalized = value.toLowerCase().trim();
  if (COMMON_PASSWORDS.has(normalized)) {
    return {
      valid: false,
      error: "That passphrase is too common. Try a short personal sentence.",
      score: 1,
      label: "WEAK",
    };
  }

  const classes =
    Number(/[a-z]/.test(value)) +
    Number(/[A-Z]/.test(value)) +
    Number(/[0-9]/.test(value)) +
    Number(/[^a-zA-Z0-9]/.test(value));

  if (value.length < 16 && classes < 3) {
    return {
      valid: false,
      error: "Under 16 characters, include at least 3 of: lowercase, uppercase, number, symbol.",
      score: 2,
      label: "FAIR",
    };
  }

  if (value.length >= 20 && classes >= 2) {
    return { valid: true, score: 4, label: "STRONG" };
  }
  if (value.length >= 16 || classes >= 4) {
    return { valid: true, score: 3, label: "GOOD" };
  }
  return { valid: true, score: 3, label: "GOOD" };
}
