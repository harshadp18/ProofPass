import { asciiEncode, b64uEncode, bytesToHex, utf8Encode } from './encoding';

export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', data as BufferSource);
  return new Uint8Array(buf);
}

export const sha256Hex = async (data: Uint8Array): Promise<string> =>
  bytesToHex(await sha256(data));
export const sha256HexUtf8 = (s: string): Promise<string> => sha256Hex(utf8Encode(s));
export const sha256B64u = async (data: Uint8Array): Promise<string> =>
  b64uEncode(await sha256(data));
/** base64url(sha256(ascii(s))): SD-JWT digests and `sd_hash`. */
export const sha256B64uAscii = (s: string): Promise<string> => sha256B64u(asciiEncode(s));
/** `mbx` / `wallet_links.secret_hash` = base64url(sha256(utf8(secret))) — the one base64url hash (P-7). */
export const mailboxHash = (secret: string): Promise<string> => sha256B64u(utf8Encode(secret));
/** `code_hash`, `token_hash`, `key_hash` = sha256 hex (§4.1). */
export const secretHashHex = (secret: string): Promise<string> => sha256HexUtf8(secret);

/** Constant-time string comparison (length leak only). */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const ab = utf8Encode(a);
  const bb = utf8Encode(b);
  let diff = ab.length ^ bb.length;
  const n = Math.max(ab.length, bb.length);
  for (let i = 0; i < n; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}
