/** Signature of a PDF, steps 1 to 7 of SPEC §5.14.3. The first failure decides. */
import { createHash, createPublicKey, verify as verifySignature } from 'node:crypto';
import { fromBER, OctetString } from 'asn1js';
import { Certificate, ContentInfo, SignedData } from 'pkijs';
import type { AttestReason } from '../verdict';
import { parseCertificate } from './chain';
import { hasPackedSignature } from './pdf-file';
import { dictionaryAround, pdfDate, type PdfDictionary } from './pdf-objects';

type Refusal = Exclude<AttestReason, 'OK'>;
export type PdfSignature =
  | {
      ok: true;
      format: string;
      signer: Certificate;
      /** All certificates in the file, with the one of the signer. */
      embedded: Certificate[];
      signingTime: Date | null;
    }
  | { ok: false; reason: Refusal; /** Name of a format that we do not know. */ detail?: string };

/** For `scripts/`: what could be read, also when the signature is refused. */
export interface PdfSignatureFacts {
  result: PdfSignature;
  format?: string;
  digest?: string;
  signatures: number;
  coversFile: boolean;
  signer?: Certificate;
  embedded: Certificate[];
  signingTime?: Date | null;
}

const BYTE_RANGE = /\/ByteRange\s*\[\s*(\d{1,10})\s+(\d{1,10})\s+(\d{1,10})\s+(\d{1,10})\s*\]/g;
/** A CMS envelope over the bytes of the file. */
const DETACHED = ['adbe.pkcs7.detached', 'ETSI.CAdES.detached'];
/** A CMS envelope that holds the SHA-1 of the bytes. */
const HASH_INSIDE = 'adbe.pkcs7.sha1';
/** No envelope: `/Contents` is the RSA signature, `/Cert` has the certificates. */
const BARE_RSA = 'adbe.x509.rsa_sha1';

const SIGNED_DATA = '1.2.840.113549.1.7.2';
const SIGNING_TIME = '1.2.840.113549.1.9.5';
const DIGESTS: Record<string, string> = {
  '2.16.840.1.101.3.4.2.1': 'SHA-256',
  '2.16.840.1.101.3.4.2.2': 'SHA-384',
  '2.16.840.1.101.3.4.2.3': 'SHA-512',
};
const SHA1 = '1.3.14.3.2.26';
/** RSA (hash named by the digest), RSA-PSS, RSA with SHA-2, ECDSA with SHA-2. */
const SIGNATURES = [
  ...['1', '10', '11', '12', '13'].map((n) => `1.2.840.113549.1.1.${n}`),
  ...['2', '3', '4'].map((n) => `1.2.840.10045.4.3.${n}`),
];
const RSA_WITH_SHA1 = '1.2.840.113549.1.1.5';
const MIN_RSA_BITS = 2048;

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

const isCertificate = (c: unknown): c is Certificate => c instanceof Certificate;

/** The certificates of `/Cert`: one string or an array of them. The first is the signer. */
function certificatesOf(dictionary: PdfDictionary): Certificate[] {
  const value = dictionary.entries.get('Cert');
  const strings = value?.type === 'array' ? value.items : value ? [value] : [];
  return strings.slice(0, 20).flatMap((s, i) => {
    if (s.type !== 'string') return [];
    try {
      return [parseCertificate(s.bytes)];
    } catch (e) {
      // Without the first one we would take another certificate for the signer.
      if (i === 0) throw e;
      return [];
    }
  });
}

/** Everything about the last signature. `result` is the verdict; the rest is for the print-out. */
export async function readPdfSignature(pdf: Uint8Array): Promise<PdfSignatureFacts> {
  const facts: PdfSignatureFacts = {
    result: { ok: false, reason: 'PDF_UNREADABLE' },
    signatures: 0,
    coversFile: false,
    embedded: [],
  };
  const no = (reason: Refusal, detail?: string): PdfSignatureFacts => ({
    ...facts,
    result: { ok: false, reason, ...(detail ? { detail } : {}) },
  });
  // One character per byte, so positions in the text are positions in the file.
  const text = Buffer.from(pdf.buffer, pdf.byteOffset, pdf.byteLength).toString('latin1');

  if (!text.slice(0, 1024).includes('%PDF-')) return no('PDF_UNREADABLE');
  const ranges = [...text.matchAll(BYTE_RANGE)];
  facts.signatures = ranges.length;
  if (/\/Encrypt\s*(\d+\s+\d+\s+R|<<)/.test(text)) return no('PDF_ENCRYPTED');

  const range = ranges.at(-1);
  if (!range) return no(hasPackedSignature(pdf, text) ? 'BAD_CONTENTS_GAP' : 'NO_SIGNATURE');
  const dictionary = dictionaryAround(text, range.index);
  const named = dictionary?.entries.get('SubFilter');
  const format = named?.type === 'name' ? named.text : undefined;
  facts.format = format;

  const [a, b, c, d] = range.slice(1).map(Number) as [number, number, number, number];
  const signedEnd = c + d;
  // Only white space may follow: anything else was added after signing.
  if (
    a !== 0 ||
    c <= b ||
    signedEnd > pdf.length ||
    !/^[\0\t\n\f\r ]*$/.test(text.slice(signedEnd))
  )
    return no('BYTES_OUTSIDE_SIGNATURE');
  facts.coversFile = true;

  const gap = text.slice(b, c);
  if (!/^<[0-9A-Fa-f]+>$/.test(gap)) return no('BAD_CONTENTS_GAP');
  if (!format) return no('UNSUPPORTED_SIGNATURE');
  // The bytes that are not signed must be the signature itself, and not another part of the file.
  const contents = dictionary!.entries.get('Contents');
  if (contents?.type !== 'string' || contents.from !== b || contents.to !== c)
    return no('BAD_CONTENTS_GAP');

  const before = pdf.subarray(0, b);
  const after = pdf.subarray(c, signedEnd);
  const printed = pdfDate(dictionary!.entries.get('M'));
  const yes = (signer: Certificate, signingTime: Date | null): PdfSignatureFacts => ({
    ...facts,
    signer,
    signingTime,
    result: { ok: true, format, signer, embedded: facts.embedded, signingTime },
  });

  if (format === BARE_RSA) {
    try {
      facts.embedded = certificatesOf(dictionary!);
    } catch {
      return no('BAD_CMS');
    }
    const signer = facts.embedded[0];
    // The zeros after the end of the structure are padding.
    const { offset, result } = fromBER(own(contents.bytes));
    if (!signer || offset === -1 || !(result instanceof OctetString)) return no('BAD_CMS');
    facts.signer = signer;
    facts.signingTime = printed;
    const key = createPublicKey({
      key: Buffer.from(signer.subjectPublicKeyInfo.toSchema().toBER(false)),
      format: 'der',
      type: 'spki',
    });
    if (
      key.asymmetricKeyType !== 'rsa' ||
      (key.asymmetricKeyDetails?.modulusLength ?? 0) < MIN_RSA_BITS
    )
      return no('UNSUPPORTED_SIGNATURE', format);
    const signature = Buffer.from(result.getValue());
    const data = Buffer.from(own(before, after));
    // Despite its name the format may also use SHA-2 (ISO 32000-1, table 257).
    for (const hash of ['SHA1', 'SHA256', 'SHA384', 'SHA512'])
      if (verifySignature(`RSA-${hash}`, data, key, signature)) {
        facts.digest = hash.replace('SHA', 'SHA-');
        return yes(signer, printed);
      }
    return no('DIGEST_MISMATCH');
  }

  const hashInside = format === HASH_INSIDE;
  if (!hashInside && !DETACHED.includes(format)) return no('UNSUPPORTED_SIGNATURE', format);

  const signedData = parseSignedData(contents.bytes);
  if (!signedData || signedData.signerInfos.length === 0) return no('BAD_CMS');
  facts.embedded = (signedData.certificates ?? []).filter(isCertificate);
  const signingTime = signingTimeOf(signedData) ?? printed;
  facts.signingTime = signingTime;
  const info = signedData.signerInfos[0]!;
  const digest = info.digestAlgorithm.algorithmId;
  facts.digest = DIGESTS[digest] ?? (digest === SHA1 ? 'SHA-1' : digest);
  const inside = signedData.encapContentInfo.eContent;
  const detail = facts.digest === 'SHA-1' && !hashInside ? `${format} (SHA-1)` : format;
  if (
    signedData.signerInfos.length > 1 ||
    // With content inside the CMS, `verify` checks that content and not the file.
    !!inside !== hashInside ||
    !(DIGESTS[digest] || (hashInside && digest === SHA1)) ||
    !(
      SIGNATURES.includes(info.signatureAlgorithm.algorithmId) ||
      (hashInside && info.signatureAlgorithm.algorithmId === RSA_WITH_SHA1)
    )
  )
    return no('UNSUPPORTED_SIGNATURE', detail);

  try {
    if (inside) {
      const hash = createHash('sha1').update(before).update(after).digest();
      if (!hash.equals(Buffer.from(inside.getValue()))) return no('DIGEST_MISMATCH');
    }
    const result = await signedData.verify({
      signer: 0,
      ...(inside ? {} : { data: own(before, after) }),
      checkChain: false,
      extendedMode: true,
    });
    if (result.signerCertificate) facts.signer = result.signerCertificate;
    if (!result.signatureVerified || !result.signerCertificate) return no('DIGEST_MISMATCH');
    return yes(result.signerCertificate, signingTime);
  } catch {
    return no('DIGEST_MISMATCH');
  }
}

export const checkPdfSignature = async (pdf: Uint8Array): Promise<PdfSignature> =>
  (await readPdfSignature(pdf)).result;
