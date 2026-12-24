/** Where to look for the QR code of a whole page or photo, and what a decoded text is. Pure. */

export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Longest side of the picture that the decoder gets. */
  target: number;
}

/** The whole picture first, then smaller versions, then overlapping parts in more detail. */
export function scanPlan(width: number, height: number): Region[] {
  const longest = Math.max(width, height);
  const whole = (target: number): Region => ({ x: 0, y: 0, width, height, target });
  // A photo has more detail than the decoder needs; blur and noise go away when it gets smaller.
  const plan = [...new Set([2000, 4000, 1400, 900].map((t) => Math.min(t, longest)))].map(whole);
  for (const parts of [2, 3, 4]) {
    // Each part overlaps half of its neighbour, so a code is never cut in every part.
    const w = Math.ceil((width * 2) / (parts + 1));
    const h = Math.ceil((height * 2) / (parts + 1));
    for (let row = 0; row < parts; row++)
      for (let column = 0; column < parts; column++)
        plan.push({
          x: Math.round((column * (width - w)) / (parts - 1)),
          y: Math.round((row * (height - h)) / (parts - 1)),
          width: w,
          height: h,
          target: Math.min(2000, Math.max(w, h) * 2),
        });
  }
  return plan;
}

export type QrKind = "SECURE" | "SIGNED" | "LEGACY_XML" | "OTHER";

/** `header.payload.signature` of a compact JWS; the header is JSON, so it starts with `{"`. */
const COMPACT_JWS = /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/;
const MAX_SIGNED = 8192;

/**
 * Only a text with a signature may go to the bridge: `SECURE`, the digits of an Aadhaar Secure QR
 * code, or `SIGNED`, a compact JWS as on a marksheet with a signed code (F-30).
 */
export function qrKind(text: string): QrKind {
  if (/^[0-9]{500,7089}$/.test(text)) return "SECURE";
  if (text.length <= MAX_SIGNED && COMPACT_JWS.test(text)) return "SIGNED";
  return /^\uFEFF?\s*<(\/?\?xml|\/?PrintLetterBarcodeData)/i.test(text) ? "LEGACY_XML" : "OTHER";
}
