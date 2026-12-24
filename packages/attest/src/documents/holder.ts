/**
 * The name on a document, read in the wallet before anything is sent, for the question "Is this your
 * document?" (DV-78). No signature is checked here, so it proves nothing.
 */
import { layoutOf } from '../aadhaar/parse';
import { linesOfRows, type PageText } from '../marksheet/rows';
import { clearFields } from './clear';
import { factsOf } from './facts';

const text = (value: unknown): string | null =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 120) || null : null;

/** The name that the claims of a checked document hold. */
export const nameInClaims = (claims: Readonly<Record<string, unknown>>): string | null =>
  text(claims.name) ?? text(claims.studentName) ?? text(claims.holderName);

export function nameOnPage(page: PageText, at: Date): string | null {
  const facts = factsOf(null, page, linesOfRows(page.rows), at);
  return (facts && nameInClaims(facts.document.claims)) ?? text(clearFields(page, at).holderName);
}

const JWS = /^[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+$/;
/** The payload of a signed QR code of a marksheet. */
export function nameInSignedQr(code: string): string | null {
  try {
    const part = JWS.exec(code.trim())![1]!.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(part), (c) => c.charCodeAt(0));
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return text((payload as { name?: unknown } | null)?.name);
  } catch {
    return null;
  }
}

/** Enough for the fields in front of the name. */
const FIRST_BYTES = 2_048;
/** The digits of an Aadhaar Secure QR code. Only its name is taken; the photo is not unpacked. */
export async function nameInSecureQr(digits: string): Promise<string | null> {
  if (!/^[0-9]{500,7089}$/.test(digits)) return null;
  const hex = BigInt(digits).toString(16);
  const even = hex.length % 2 ? `0${hex}` : hex;
  const packed = Uint8Array.from(even.match(/../g)!, (pair) => parseInt(pair, 16));
  const format = packed[0] === 0x1f && packed[1] === 0x8b ? 'gzip' : 'deflate';
  const reader = new Blob([packed])
    .stream()
    .pipeThrough(new DecompressionStream(format))
    .getReader();
  let start = '';
  try {
    while (start.length < FIRST_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const b of (value as Uint8Array).subarray(0, FIRST_BYTES))
        start += String.fromCharCode(b);
    }
  } catch {
    // The bridge says what is wrong with the code. What was unpacked before can hold the name.
  } finally {
    reader.cancel().catch(() => undefined);
  }
  const fields = start.split('\xff');
  const { name } = layoutOf(fields[0]!);
  // The last piece can be cut off.
  return fields.length > name + 1 ? text(fields[name]) : null;
}
