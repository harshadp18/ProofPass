/**
 * Common-password list (SPEC §8.1.1). PLACEHOLDER: the full list (first 1,000 lines of SecLists
 * Passwords/Common-Credentials/10k-most-common.txt, MIT licence) is committed in Phase 3.
 * Entries are lower-case.
 */
export const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  'password1234',
  'password12345',
  'password123456',
  '123456789012',
  'qwertyuiop12',
  'qwerty123456',
  'letmein12345',
  'welcome12345',
  'admin1234567',
  'passphrase12',
]);
