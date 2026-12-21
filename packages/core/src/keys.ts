import { calculateJwkThumbprint, importJWK, type JWK } from 'jose';
import { b64uDecode, bytesToHex } from './encoding';

export type { JWK };

const PUBLIC_MEMBERS = ['kty', 'crv', 'x', 'y'] as const;

/** Fresh P-256 key pair; `publicJwk` contains only kty, crv, x, y (§5.1). */
export async function generateP256(): Promise<{ privateJwk: JWK; publicJwk: JWK }> {
  const kp = (await globalThis.crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const full = (await globalThis.crypto.subtle.exportKey('jwk', kp.privateKey)) as JWK;
  const privateJwk: JWK = { kty: full.kty, crv: full.crv, x: full.x, y: full.y, d: full.d };
  return { privateJwk, publicJwk: publicJwkFrom(privateJwk) };
}

export function publicJwkFrom(jwk: JWK): JWK {
  const out: JWK = {};
  for (const k of PUBLIC_MEMBERS) if (jwk[k] !== undefined) out[k] = jwk[k];
  return out;
}

function is32ByteB64u(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  try {
    return b64uDecode(v).length === 32;
  } catch {
    return false;
  }
}

/** Throws unless jwk is a P-256 public key with 32-byte x/y and no `d`. */
export function assertP256PublicJwk(jwk: unknown): asserts jwk is JWK {
  if (typeof jwk !== 'object' || jwk === null || Array.isArray(jwk))
    throw new Error('jwk must be an object');
  const j = jwk as Record<string, unknown>;
  if (j.kty !== 'EC' || j.crv !== 'P-256') throw new Error('jwk must be EC P-256');
  if (!is32ByteB64u(j.x) || !is32ByteB64u(j.y)) throw new Error('jwk x/y must be 32 bytes');
  if ('d' in j) throw new Error('jwk must not contain a private key');
}

export function isP256PublicJwk(jwk: unknown): jwk is JWK {
  try {
    assertP256PublicJwk(jwk);
    return true;
  } catch {
    return false;
  }
}

/** RFC 7638 SHA-256 thumbprint (base64url). Equal to the issuer `kid`. */
export const thumbprint = (publicJwk: JWK): Promise<string> =>
  calculateJwkThumbprint(publicJwk, 'sha256');

export async function thumbprintBytes32(publicJwk: JWK): Promise<`0x${string}`> {
  return `0x${bytesToHex(b64uDecode(await thumbprint(publicJwk)))}`;
}

/** kid (base64url thumbprint) → bytes32 hex. */
export function kidToBytes32(kid: string): `0x${string}` {
  const b = b64uDecode(kid);
  if (b.length !== 32) throw new Error('kid must decode to 32 bytes');
  return `0x${bytesToHex(b)}`;
}

export const importEs256 = (jwk: JWK) => importJWK(jwk, 'ES256');
