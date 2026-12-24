/** Is this a PDF, and did a program write it again? Both from the bytes alone, whatever its name says. */
import { inflateSync } from 'node:zlib';

/** Readers allow some bytes before the header. */
const HEAD_BYTES = 1024;
const HEADER = '%PDF-';
/** A picture can hold these letters, but a PDF never starts like a picture. */
const PICTURES = ['\x89PNG', '\xff\xd8\xff', 'GIF8', 'RIFF', 'II*\0', 'MM\0*'];

export function isPdf(bytes: Uint8Array): boolean {
  const head = Array.from(bytes.subarray(0, HEAD_BYTES), (b) => String.fromCharCode(b)).join('');
  return head.includes(HEADER) && !PICTURES.some((start) => head.startsWith(start));
}

/** Against files that unpack to a very large text. */
const MAX_STREAMS = 500;
const MAX_STREAM_BYTES = 4_000_000;
const MAX_TOTAL_BYTES = 20_000_000;

/**
 * A program that saves a signed PDF again often packs its objects, also the one of the signature. No
 * signer does that: the signature must stand in the file at the place that it names. So it only tells a
 * file that was saved again from one that never had a signature; both are refused.
 */
export function hasPackedSignature(pdf: Uint8Array, text: string): boolean {
  let total = 0;
  let streams = 0;
  for (const { index } of text.matchAll(/\/ObjStm\b/g)) {
    if (++streams > MAX_STREAMS || total > MAX_TOTAL_BYTES) return false;
    const start = /stream\r?\n/g;
    start.lastIndex = index;
    const from = start.exec(text) && start.lastIndex;
    const to = from ? text.indexOf('endstream', from) : -1;
    if (!from || to === -1) return false;
    try {
      const packed = inflateSync(pdf.subarray(from, to), { maxOutputLength: MAX_STREAM_BYTES });
      total += packed.length;
      if (packed.includes('/ByteRange')) return true;
    } catch {
      // Another filter or a damaged stream: nothing is known about it.
    }
  }
  return false;
}
