/** Text of a Secure QR → signed bytes and signature (SPEC §5.14.2 "Decode"). */
import { gunzipSync, inflateSync } from 'node:zlib';

const MAX_OUTPUT = 16_384;
const SIGNATURE_BYTES = 256;
const MIN_TOTAL_BYTES = 300;

export type Decoded =
  | { ok: true; bytes: Buffer; body: Buffer; signature: Buffer }
  | { ok: false; reason: 'NOT_SECURE_QR' | 'QR_CORRUPT' };

/** `body` and `signature` are views of `bytes`: overwriting `bytes` clears them too. */
export function decodeSecureQr(text: string): Decoded {
  if (!/^[0-9]{500,7089}$/.test(text)) return { ok: false, reason: 'NOT_SECURE_QR' };
  const hex = BigInt(text).toString(16);
  const packed = Buffer.from(hex.length % 2 ? `0${hex}` : hex, 'hex');
  try {
    const unpack =
      packed[0] === 0x1f && packed[1] === 0x8b
        ? gunzipSync
        : packed[0] === 0x78
          ? inflateSync
          : null;
    if (!unpack) return { ok: false, reason: 'NOT_SECURE_QR' };
    const bytes = unpack(packed, { maxOutputLength: MAX_OUTPUT });
    if (bytes.length <= MIN_TOTAL_BYTES) return { ok: false, reason: 'QR_CORRUPT' };
    const split = bytes.length - SIGNATURE_BYTES;
    return { ok: true, bytes, body: bytes.subarray(0, split), signature: bytes.subarray(split) };
  } catch {
    return { ok: false, reason: 'QR_CORRUPT' };
  } finally {
    packed.fill(0);
  }
}
