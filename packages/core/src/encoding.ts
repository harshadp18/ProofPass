/** base64url (RFC 4648 §5, no padding), UTF-8, hex and randomness helpers. Browser + Node. */

const B64U_RE = /^[A-Za-z0-9_-]*$/;

export function b64uEncode(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Strict decoder: rejects padding, non-alphabet characters and impossible lengths. */
export function b64uDecode(s: string): Uint8Array {
  if (!B64U_RE.test(s) || s.length % 4 === 1) throw new Error('invalid base64url');
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

export const utf8Encode = (s: string): Uint8Array => enc.encode(s);
export const utf8Decode = (b: Uint8Array): string => dec.decode(b);

export const b64uEncodeString = (s: string): string => b64uEncode(utf8Encode(s));
export const b64uDecodeString = (s: string): string => utf8Decode(b64uDecode(s));

/** ASCII bytes; throws on any non-ASCII character (used for digests over base64url strings). */
export function asciiEncode(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c > 0x7f) throw new Error('non-ASCII input');
    out[i] = c;
  }
  return out;
}

export function bytesToHex(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += x.toString(16).padStart(2, '0');
  return s;
}

export function hexToBytes(hex: string): Uint8Array {
  const h = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (!/^(?:[0-9a-fA-F]{2})*$/.test(h)) throw new Error('invalid hex');
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Cryptographically secure random bytes (never Math.random, §4.1). */
export function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export const randomB64u = (n: number): string => b64uEncode(randomBytes(n));
/** 16 random bytes → 22 chars (requestId, offerId, docId). */
export const randomId22 = (): string => randomB64u(16);
/** 32 random bytes → 43 chars (nonces, offer codes, mailbox secrets). */
export const randomB64u43 = (): string => randomB64u(32);
