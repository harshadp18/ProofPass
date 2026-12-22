/**
 * Invented A4 letters that carry a test Secure QR the way a downloaded document does: small, below
 * another QR code, and optionally behind a password. No government name, emblem or layout is used.
 */
import { createHash } from 'node:crypto';
import { PDFDocument, PDFHexString, PDFName, PDFRawStream, StandardFonts } from 'pdf-lib';
import QRCode from 'qrcode';
import { qrPng } from './png';

export const LETTER_PASSWORD = 'DEMO2001';

export async function drawLetter(digits: string): Promise<PDFDocument> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([595, 842]);
  const lines = [
    'PROOFPASS TEST LETTER. NOT AN AADHAAR.',
    'Every person and number in this file is invented.',
    'It holds two QR codes. Only the second one is signed.',
  ];
  lines.forEach((text, i) => page.drawText(text, { x: 56, y: 770 - i * 20, size: 11, font }));

  const { modules } = QRCode.create('https://proofpass.example/other-code');
  for (let y = 0; y < modules.size; y++)
    for (let x = 0; x < modules.size; x++)
      if (modules.get(y, x))
        page.drawRectangle({ x: 56 + x * 2.5, y: 640 - y * 2.5, width: 2.5, height: 2.5 });

  const image = await pdf.embedPng(qrPng(digits));
  page.drawImage(image, { x: 390, y: 180, width: 140, height: (140 * image.height) / image.width });
  return pdf;
}

/** Without strings in the file, only streams need encryption. */
export async function savePlain(pdf: PDFDocument): Promise<PDFDocument> {
  const saved = await pdf.save({ useObjectStreams: false });
  const copy = await PDFDocument.load(saved, { updateMetadata: false });
  const { Info } = copy.context.trailerInfo;
  if (Info) copy.context.delete(Info as never);
  copy.context.trailerInfo.Info = undefined;
  return copy;
}

const md5 = (...parts: Uint8Array[]) => createHash('md5').update(Buffer.concat(parts)).digest();

function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const s = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i]! + key[i % key.length]!) & 255;
    [s[i], s[j]] = [s[j]!, s[i]!];
  }
  let [i, j] = [0, 0];
  return data.map((byte) => {
    i = (i + 1) & 255;
    j = (j + s[i]!) & 255;
    [s[i], s[j]] = [s[j]!, s[i]!];
    return byte ^ s[(s[i]! + s[j]!) & 255]!;
  });
}
const rounds = (key: Uint8Array, data: Uint8Array) => {
  for (let n = 0; n < 20; n++)
    data = rc4(
      key.map((b) => b ^ n),
      data,
    );
  return data;
};

const PAD = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex');
const padded = (password: string) =>
  Buffer.concat([Buffer.from(password, 'latin1'), PAD]).subarray(0, 32);

/** Standard security handler, revision 3, 128 bit (ISO 32000-1, 7.6.3). For the test file only. */
export async function encrypt(pdf: PDFDocument, password: string): Promise<Uint8Array> {
  const { context } = pdf;
  const id = md5(Buffer.from('proofpass test letter'));
  const permissions = Buffer.from('fcffffff', 'hex');
  const strengthen = (hash: Buffer) => {
    for (let n = 0; n < 50; n++) hash = md5(hash);
    return hash;
  };
  const owner = rounds(strengthen(md5(padded(password))), padded(password));
  const key = strengthen(md5(padded(password), owner, permissions, id));
  const user = Buffer.concat([rounds(key, md5(PAD, id)), Buffer.alloc(16)]);

  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const number = Buffer.alloc(5);
    number.writeUIntLE(ref.objectNumber, 0, 3);
    number.writeUIntLE(ref.generationNumber, 3, 2);
    const contents = rc4(md5(key, number), object.contents);
    context.assign(ref, PDFRawStream.of(object.dict, contents));
  }
  const hex = (bytes: Uint8Array) => PDFHexString.of(Buffer.from(bytes).toString('hex'));
  const dictionary = context.obj({ Filter: 'Standard', V: 2, R: 3, Length: 128, P: -4 });
  dictionary.set(PDFName.of('O'), hex(owner));
  dictionary.set(PDFName.of('U'), hex(user));
  context.trailerInfo.Encrypt = context.register(dictionary);
  context.trailerInfo.ID = context.obj([hex(id), hex(id)]);
  return pdf.save({ useObjectStreams: false, addDefaultPage: false });
}
