/** A QR code with a caption as a greyscale PNG. Small on purpose: no image library is needed. */
import { crc32, deflateSync } from 'node:zlib';
import QRCode from 'qrcode';

/** 5 × 7 letters, one string of bits per row. Only the letters of the caption. */
const GLYPHS: Record<string, string> = {
  ' ': '00000 00000 00000 00000 00000 00000 00000',
  '—': '00000 00000 00000 11111 00000 00000 00000',
  A: '01110 10001 10001 11111 10001 10001 10001',
  D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111',
  F: '11111 10000 10000 11110 10000 10000 10000',
  H: '10001 10001 10001 11111 10001 10001 10001',
  K: '10001 10010 10100 11000 10100 10010 10001',
  L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001',
  N: '10001 11001 10101 10101 10101 10011 10001',
  O: '01110 10001 10001 10001 10001 10001 01110',
  P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101',
  R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110',
  T: '11111 00100 00100 00100 00100 00100 00100',
};
const SCALE = 6;
const QUIET = 4;
const TEXT_SCALE = 3;
const CAPTION_HEIGHT = 48;

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** SPEC §5.14.6: version 26, error correction L, numeric mode, scale 6. */
export const qrPng = (digits: string): Buffer =>
  draw(
    QRCode.create([{ data: digits, mode: 'numeric' }], { version: 26, errorCorrectionLevel: 'L' }),
    'PROOFPASS TEST QR — NOT AN AADHAAR',
  );

/** A code with text, as on a marksheet. */
export const textQrPng = (text: string): Buffer =>
  draw(
    QRCode.create([{ data: Buffer.from(text, 'latin1'), mode: 'byte' }], {
      version: 26,
      errorCorrectionLevel: 'L',
    }),
    'PROOFPASS TEST QR — NOT A REAL MARKSHEET',
  );

function draw({ modules }: QRCode.QRCode, caption: string): Buffer {
  const width = (modules.size + 2 * QUIET) * SCALE;
  const height = width + CAPTION_HEIGHT;
  // One filter byte in front of every row.
  const raw = Buffer.alloc((width + 1) * height, 0xff);
  for (let y = 0; y < height; y++) raw[y * (width + 1)] = 0;
  const fill = (x0: number, y0: number, size: number) => {
    for (let y = y0; y < y0 + size; y++)
      raw.fill(0, y * (width + 1) + 1 + x0, y * (width + 1) + 1 + x0 + size);
  };
  for (let y = 0; y < modules.size; y++)
    for (let x = 0; x < modules.size; x++)
      if (modules.get(y, x)) fill((x + QUIET) * SCALE, (y + QUIET) * SCALE, SCALE);

  const left = Math.floor((width - caption.length * 6 * TEXT_SCALE) / 2);
  [...caption].forEach((letter, i) =>
    GLYPHS[letter]!.split(' ').forEach((row, y) =>
      [...row].forEach((bit, x) => {
        if (bit === '1')
          fill(left + (i * 6 + x) * TEXT_SCALE, width + 6 + y * TEXT_SCALE, TEXT_SCALE);
      }),
    ),
  );

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth; colour type 0 is greyscale
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
