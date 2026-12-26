/** The one form of a wallet username, for the browser and the server (DV-80). */

const NORMAL = /^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$/;

/**
 * "@Harshad.P " and "harshad.p" are the same account. Null when the text can't be a username; a
 * wallet email is none, so it can never reach the synced vaults.
 */
export function normalUsername(raw: string): string | null {
  const name = raw.normalize('NFKC').trim().replace(/^@/, '').toLowerCase();
  return NORMAL.test(name) ? name : null;
}
