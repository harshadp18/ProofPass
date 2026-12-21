import type { ClaimValue } from '../api/common';
import { b64uDecode, b64uEncodeString, randomB64u, randomBytes, utf8Decode } from '../encoding';
import { sha256B64u, sha256B64uAscii } from '../hash';

export interface Disclosure {
  salt: string;
  name: string;
  value: unknown;
  encoded: string;
  digest: string;
}

/** §5.4 step 3. */
export async function createDisclosure(
  name: string,
  value: ClaimValue,
  salt = randomB64u(16),
): Promise<Disclosure> {
  const encoded = b64uEncodeString(JSON.stringify([salt, name, value]));
  return { salt, name, value, encoded, digest: await sha256B64uAscii(encoded) };
}

/** §5.6 step 12 (structure only): base64url → UTF-8 JSON array of 3 with string salt and name. */
export async function decodeDisclosure(encoded: string): Promise<Disclosure> {
  const parsed: unknown = JSON.parse(utf8Decode(b64uDecode(encoded)));
  if (!Array.isArray(parsed) || parsed.length !== 3)
    throw new Error('disclosure must be an array of 3');
  const [salt, name, value] = parsed as [unknown, unknown, unknown];
  if (typeof salt !== 'string' || typeof name !== 'string')
    throw new Error('salt and name must be strings');
  return { salt, name, value, encoded, digest: await sha256B64uAscii(encoded) };
}

/** Decoy digest: base64url(sha256(16 random bytes)) (§5.4 step 4). */
export const decoyDigest = (): Promise<string> => sha256B64u(randomBytes(16));

export const DECOY_COUNT = 2;
