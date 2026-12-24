import assert from "node:assert/strict";
import { test } from "node:test";
import { fileKind } from "../apps/platform/src/lib/wallet/file-kind.ts";

const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

test("a file is what its first bytes say, whatever its name is", () => {
  assert.equal(fileKind(bytes("\x89PNG\r\n\x1a\n....%PDF-1.7")), "image/png");
  assert.equal(fileKind(bytes("\xff\xd8\xff\xe0..JFIF")), "image/jpeg");
  assert.equal(fileKind(bytes("RIFF\x10\0\0\0WEBPVP8 ")), "image/webp");
  for (const brand of ["heic", "heix", "hevc", "mif1", "msf1"])
    assert.equal(fileKind(bytes(`\0\0\0\x18ftyp${brand}\0\0\0\0`)), "image/heic");
  assert.equal(fileKind(bytes("%PDF-1.7\n")), "PDF");
  assert.equal(fileKind(bytes("\n\n%PDF-1.4")), "PDF");
});

test("anything else is not guessed", () => {
  for (const text of ["", "RIFF\x10\0\0\0WAVE", "PK\x03\x04", "\0\0\0\x18ftypisom", "<html>", `${"x".repeat(1024)}%PDF-`])
    assert.equal(fileKind(bytes(text)), null);
});
