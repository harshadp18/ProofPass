import { COMMON_PASSWORDS } from './common-passwords';

export const PASSPHRASE_MIN = 12;
export const PASSPHRASE_MAX = 128;

export type PassphraseError = 'TOO_SHORT' | 'TOO_LONG' | 'TOO_COMMON' | 'TOO_SIMPLE';

/**
 * Wallet passphrase policy (SPEC §9.4, P-7): 12–128 characters; at least 16 characters or at
 * least three of lower-case, upper-case, digit, symbol; not in the common-password list.
 */
export function checkPassphrase(
  value: string,
): { ok: true } | { ok: false; error: PassphraseError } {
  const len = [...value].length;
  if (len < PASSPHRASE_MIN) return { ok: false, error: 'TOO_SHORT' };
  if (len > PASSPHRASE_MAX) return { ok: false, error: 'TOO_LONG' };
  if (COMMON_PASSWORDS.has(value.toLowerCase().trim())) return { ok: false, error: 'TOO_COMMON' };
  if (len < 16) {
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(value)).length;
    if (classes < 3) return { ok: false, error: 'TOO_SIMPLE' };
  }
  return { ok: true };
}
