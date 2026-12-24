/** What a file is, from its first bytes. The name can be wrong: a scan is often renamed to `.pdf`. Pure. */
export type FileKind = "PDF" | "image/png" | "image/jpeg" | "image/webp" | "image/heic" | null;

/** Readers allow some bytes before the header of a PDF. */
export const HEAD_BYTES = 1024;

export function fileKind(head: Uint8Array): FileKind {
  const text = Array.from(head.subarray(0, HEAD_BYTES), (b) => String.fromCharCode(b)).join("");
  // Pictures first: a PDF can hold one, but it never starts with one.
  if (text.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (text.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (text.startsWith("RIFF") && text.slice(8, 12) === "WEBP") return "image/webp";
  // The pictures of an iPhone. Most browsers can't open them.
  if (/^.{4}ftyp(?:hei[cxms]|hev[cxms]|mif1|msf1)/s.test(text)) return "image/heic";
  return text.includes("%PDF-") ? "PDF" : null;
}
