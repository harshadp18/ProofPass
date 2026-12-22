/** Signature of a PDF, steps 1 to 7 of SPEC §5.14.3. The first failure decides. */
import { fromBER } from 'asn1js';
import { ContentInfo, SignedData, type Certificate } from 'pkijs';
import type { AttestReason } from '../verdict';

export type PdfSignature =
  | { ok: true; signedData: SignedData; signer: Certificate; signingTime: Date | null }
  | { ok: false; reason: Exclude<AttestReason, 'OK'> };

const BYTE_RANGE = /\/ByteRange\s*\[\s*(\d{1,10})\s+(\d{1,10})\s+(\d{1,10})\s+(\d{1,10})\s*\]/g;
const SUB_FILTERS = ['adbe.pkcs7.detached', 'ETSI.CAdES.detached'];

const SIGNED_DATA = '1.2.840.113549.1.7.2';
const SIGNING_TIME = '1.2.840.113549.1.9.5';
/** SHA-256, SHA-384, SHA-512. */
const DIGESTS = ['1', '2', '3'].map((n) => `2.16.840.1.101.3.4.2.${n}`);
/** RSA (hash named by the digest), RSA-PSS, RSA with SHA-2, ECDSA with SHA-2. Never SHA-1. */
const SIGNATURES = [
  ...['1', '10', '11', '12', '13'].map((n) => `1.2.840.113549.1.1.${n}`),
  ...['2', '3', '4'].map((n) => `1.2.840.10045.4.3.${n}`),
];

/** Copies into an own ArrayBuffer: a Node buffer can be a view of a shared pool. */
const own = (...parts: Uint8Array[]): ArrayBuffer => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out.buffer;
};

function parseSignedData(cms: Uint8Array): SignedData | null {
  try {
    const { offset, result } = fromBER(own(cms));
    if (offset === -1) return null;
    const info = new ContentInfo({ schema: result });
    if (info.contentType !== SIGNED_DATA) return null;
    return new SignedData({ schema: info.content });
  } catch {
    return null;
  }
}

function signingTimeOf(signedData: SignedData): Date | null {
  const attribute = signedData.signerInfos[0]!.signedAttrs?.attributes.find(
    (a) => a.type === SIGNING_TIME,
  );
  const value = (attribute?.values[0] as { toDate?: () => Date } | undefined)?.toDate?.();
  return value && !Number.isNaN(value.getTime()) ? value : null;
}

export async function checkPdfSignature(pdf: Uint8Array): Promise<PdfSignature> {
  const no = (reason: Exclude<AttestReason, 'OK'>): PdfSignature => ({ ok: false, reason });
  // One character per byte, so positions in the text are positions in the file.
  const text = Buffer.from(pdf.buffer, pdf.byteOffset, pdf.byteLength).toString('latin1');

  if (!text.slice(0, 1024).includes('%PDF-')) return no('PDF_UNREADABLE');
  if (/\/Encrypt\s*(\d+\s+\d+\s+R|<<)/.test(text)) return no('PDF_ENCRYPTED');

  const range = [...text.matchAll(BYTE_RANGE)].at(-1);
  if (!range) return no('NO_SIGNATURE');
  const [a, b, c, d] = range.slice(1).map(Number) as [number, number, number, number];
  if (a !== 0 || c <= b || c + d !== pdf.length) return no('BYTES_OUTSIDE_SIGNATURE');

  const gap = text.slice(b, c);
  if (!/^<[0-9A-Fa-f]+>$/.test(gap)) return no('BAD_CONTENTS_GAP');

  const start = text.lastIndexOf('obj', range.index);
  const end = text.indexOf('endobj', range.index);
  const dictionary = text.slice(Math.max(start, 0), end === -1 ? undefined : end);
  const subFilter = /\/SubFilter\s*\/([A-Za-z0-9.]+)/.exec(dictionary)?.[1];
  if (!subFilter || !SUB_FILTERS.includes(subFilter)) return no('UNSUPPORTED_SIGNATURE');

  const signedData = parseSignedData(Buffer.from(gap.slice(1, -1), 'hex'));
  if (!signedData || signedData.signerInfos.length === 0) return no('BAD_CMS');
  const [info] = signedData.signerInfos;
  if (
    signedData.signerInfos.length > 1 ||
    // With content inside the CMS, `verify` would check that content and not the file.
    signedData.encapContentInfo.eContent ||
    !DIGESTS.includes(info!.digestAlgorithm.algorithmId) ||
    !SIGNATURES.includes(info!.signatureAlgorithm.algorithmId)
  )
    return no('UNSUPPORTED_SIGNATURE');

  try {
    const result = await signedData.verify({
      signer: 0,
      data: own(pdf.subarray(0, b), pdf.subarray(c)),
      checkChain: false,
      extendedMode: true,
    });
    if (!result.signatureVerified || !result.signerCertificate) return no('DIGEST_MISMATCH');
    return {
      ok: true,
      signedData,
      signer: result.signerCertificate,
      signingTime: signingTimeOf(signedData),
    };
  } catch {
    return no('DIGEST_MISMATCH');
  }
}
