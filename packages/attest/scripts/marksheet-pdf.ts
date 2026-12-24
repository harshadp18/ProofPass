/**
 * Builds signed test marksheets (SPEC §5.14.6). All data is invented. The same keys and dates give
 * the same bytes. Used by `gen-fixtures.ts` and by the tests; never part of an app.
 */
import { createHash, createPrivateKey, sign as signWithKey } from 'node:crypto';
import {
  BitString,
  fromBER,
  Integer,
  Null,
  ObjectIdentifier,
  OctetString,
  PrintableString,
  UTCTime,
  Utf8String,
} from 'asn1js';
import { PDFDocument, PDFHexString, PDFName, PDFNumber, PDFString, StandardFonts } from 'pdf-lib';
import {
  AccessDescription,
  AlgorithmIdentifier,
  Attribute,
  AttributeTypeAndValue,
  BasicConstraints,
  Certificate,
  CertificatePolicies,
  ContentInfo,
  EncapsulatedContentInfo,
  Extension,
  GeneralName,
  InfoAccess,
  IssuerAndSerialNumber,
  PolicyInformation,
  SignedAndUnsignedAttributes,
  SignedData,
  SignerInfo,
} from 'pkijs';

export const SIGNED_AT = new Date('2026-06-01T06:00:00Z');
const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };

/** PKCS#8 → key pair. */
export async function importKeys(pkcs8: Uint8Array): Promise<CryptoKeyPair> {
  const { subtle } = crypto;
  const privateKey = await subtle.importKey('pkcs8', new Uint8Array(pkcs8), RSA, true, ['sign']);
  const { kty, n, e } = await subtle.exportKey('jwk', privateKey);
  const publicKey = await subtle.importKey('jwk', { kty, n, e }, RSA, true, ['verify']);
  return { privateKey, publicKey };
}

export interface Identity {
  certificate: Certificate;
  keys: CryptoKeyPair;
}

export async function makeCertificate(input: {
  organisation?: string;
  commonName: string;
  serial: number;
  keys: CryptoKeyPair;
  /** Missing: self-signed. */
  issuer?: Identity;
  ca?: boolean;
  /** Policy of CCA India for the machine of an organisation. Default: every named organisation. */
  documentSigner?: boolean;
  /** First byte of the key usage; missing: the certificate has no such field. */
  keyUsage?: number;
  /** Subject `serialNumber`. */
  orgSerial?: string;
  hash?: 'SHA-1' | 'SHA-256';
  /** "CA Issuers": where the file of the issuer should be. */
  issuerAddress?: string;
  from?: string;
  to?: string;
}): Promise<Identity> {
  const c = new Certificate();
  c.version = 2;
  c.serialNumber = new Integer({ value: input.serial });
  const name = (type: string, value: string) =>
    new AttributeTypeAndValue({ type, value: new Utf8String({ value }) });
  c.subject.typesAndValues.push(
    new AttributeTypeAndValue({ type: '2.5.4.6', value: new PrintableString({ value: 'IN' }) }),
    ...(input.organisation ? [name('2.5.4.10', input.organisation)] : []),
    name('2.5.4.3', input.commonName),
    ...(input.orgSerial ? [name('2.5.4.5', input.orgSerial)] : []),
  );
  c.issuer = input.issuer ? input.issuer.certificate.subject : c.subject;
  c.notBefore.value = new Date(input.from ?? '2026-01-01T00:00:00Z');
  c.notAfter.value = new Date(input.to ?? '2036-01-01T00:00:00Z');
  c.extensions = [
    new Extension({
      extnID: '2.5.29.19',
      critical: true,
      extnValue: new BasicConstraints({ cA: input.ca ?? false }).toSchema().toBER(false),
    }),
  ];
  if (input.keyUsage !== undefined)
    c.extensions.push(
      new Extension({
        extnID: '2.5.29.15',
        critical: true,
        extnValue: new BitString({ valueHex: Uint8Array.of(input.keyUsage).buffer }).toBER(false),
      }),
    );
  if (input.documentSigner ?? (input.organisation !== undefined && !input.ca))
    c.extensions.push(
      new Extension({
        extnID: '2.5.29.32',
        critical: false,
        extnValue: new CertificatePolicies({
          certificatePolicies: [new PolicyInformation({ policyIdentifier: '2.16.356.100.10.1' })],
        })
          .toSchema()
          .toBER(false),
      }),
    );
  if (input.issuerAddress)
    c.extensions.push(
      new Extension({
        extnID: '1.3.6.1.5.5.7.1.1',
        critical: false,
        extnValue: new InfoAccess({
          accessDescriptions: [
            new AccessDescription({
              accessMethod: '1.3.6.1.5.5.7.48.2',
              accessLocation: new GeneralName({ type: 6, value: input.issuerAddress }),
            }),
          ],
        })
          .toSchema()
          .toBER(false),
      }),
    );
  await c.subjectPublicKeyInfo.importKey(input.keys.publicKey);
  const hash = input.hash ?? 'SHA-256';
  // A WebCrypto RSA key is bound to one hash.
  const pkcs8 = await crypto.subtle.exportKey(
    'pkcs8',
    (input.issuer?.keys ?? input.keys).privateKey,
  );
  const signingKey = await crypto.subtle.importKey('pkcs8', pkcs8, { ...RSA, hash }, false, [
    'sign',
  ]);
  await c.sign(signingKey, hash);
  return { certificate: c, keys: input.keys };
}

export interface MarksheetText {
  title?: string[];
  exam?: string;
  name?: string;
  year?: string;
  result?: string;
  percentage?: string | null;
  extraLines?: string[];
  /** Replaces the whole text of the page: another layout. */
  lines?: string[];
  /** Text at its place, drawn in this order: `[x, y from the top, text]`. Replaces the page too. */
  cells?: readonly (readonly [number, number, string])[];
  pages?: number;
}

export async function drawMarksheet(text: MarksheetText = {}): Promise<PDFDocument> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('ProofPass test marksheet');
  pdf.setProducer('ProofPass test documents');
  pdf.setCreator('ProofPass test documents');
  pdf.setCreationDate(SIGNED_AT);
  pdf.setModificationDate(SIGNED_AT);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([595, 842]);
  const percentage = text.percentage === undefined ? '81.50%' : text.percentage;
  const lines = text.lines ?? [
    ...(text.title ?? ['Demo State Board', 'Statement of Marks']),
    `Examination: ${text.exam ?? 'Higher Secondary Certificate (Class XII)'}`,
    `Year of passing: ${text.year ?? '2025'}`,
    `Name: ${text.name ?? 'Demo Holder Two'}`,
    'Physics: 78',
    'Chemistry: 80',
    'Mathematics: 86',
    `Result: ${text.result ?? 'PASS'}`,
    ...(percentage === null ? [] : [`Percentage: ${percentage}`]),
    ...(text.extraLines ?? []),
    'PROOFPASS TEST DOCUMENT. NOT A REAL MARKSHEET. INVENTED PERSON.',
  ];
  if (text.cells)
    for (const [x, y, cell] of text.cells) page.drawText(cell, { x, y: 800 - y, size: 9, font });
  else
    lines.forEach((line, i) =>
      page.drawText(line, {
        x: 56,
        y: 770 - i * (text.lines ? 16 : 28),
        size: i === 0 && !text.lines ? 20 : 12,
        font,
      }),
    );
  for (let n = 1; n < (text.pages ?? 1); n++) pdf.addPage([595, 842]);
  return pdf;
}

/** Room for the signature: hex digits of the `/Contents` string. */
const CONTENTS = 16_000;
const RANGE = '/ByteRange [ 0 1111111111 1111111111 1111111111 ]';

const latin1 = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');
const own = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;
const fromLatin1 = (text: string) => new Uint8Array(Buffer.from(text, 'latin1'));

export interface SignOptions {
  subFilter?: string;
  hash?: 'SHA-1' | 'SHA-256' | 'SHA-512';
  /** Certificates between the signer and the root. */
  chain?: Certificate[];
  signingTime?: Date;
  /** Wrongly puts the signed bytes into the CMS as well. */
  attached?: boolean;
  signers?: number;
  /** `adbe.pkcs7.sha1` with an envelope that leaves out the SHA-1. */
  noHashInside?: boolean;
  /** `/Cert` of the format without an envelope: hex strings or strings with escapes. */
  certificates?: 'hex' | 'literal' | 'one';
  /** No `signingTime` in the envelope, as PAdES wants it: only `/M` has the time. */
  timeOnlyInM?: boolean;
}

/** A string as other PDF tools write it, with an escape for every special byte. */
const literal = (bytes: Uint8Array): PDFString =>
  PDFString.of(
    Array.from(bytes, (b, i) => {
      const c = String.fromCharCode(b);
      if ('()\\'.includes(c)) return `\\${c}`;
      if (c === '\n') return '\\n';
      if (c === '\r') return '\\r';
      // Some bytes as three digits, and the end of a line that does not count.
      return i % 7 === 0 ? `\\${b.toString(8).padStart(3, '0')}` : i % 97 === 5 ? `${c}\\\n` : c;
    }).join(''),
  );

function certificatesFor(identity: Identity, options: SignOptions) {
  if (options.subFilter !== 'adbe.x509.rsa_sha1') return {};
  const all = [identity.certificate, ...(options.chain ?? [])].map((c) =>
    Buffer.from(c.toSchema().toBER(false)),
  );
  const text: (bytes: Buffer) => PDFString | PDFHexString =
    options.certificates === 'literal'
      ? literal
      : (b: Buffer) => PDFHexString.of(b.toString('hex'));
  return { Cert: options.certificates === 'one' ? text(all[0]!) : all.map((der) => text(der)) };
}

export async function signPdf(
  pdf: PDFDocument,
  { certificate, keys }: Identity,
  options: SignOptions = {},
): Promise<Uint8Array> {
  const { context } = pdf;
  const signature = context.register(
    context.obj({
      Type: 'Sig',
      Filter: 'Adobe.PPKLite',
      SubFilter: options.subFilter ?? 'adbe.pkcs7.detached',
      ByteRange: [0, 1111111111, 1111111111, 1111111111].map((n) => PDFNumber.of(n)),
      Contents: PDFHexString.of('0'.repeat(CONTENTS)),
      M: PDFString.fromDate(options.signingTime ?? SIGNED_AT),
      ...certificatesFor({ certificate, keys }, options),
    }),
  );
  const page = pdf.getPage(0);
  const widget = context.register(
    context.obj({
      Type: 'Annot',
      Subtype: 'Widget',
      FT: 'Sig',
      Rect: [0, 0, 0, 0],
      V: signature,
      T: PDFString.of('Signature1'),
      F: 4,
      P: page.ref,
    }),
  );
  page.node.set(PDFName.of('Annots'), context.obj([widget]));
  pdf.catalog.set(PDFName.of('AcroForm'), context.obj({ SigFlags: 3, Fields: [widget] }));
  return signBytes(await pdf.save({ useObjectStreams: false }), { certificate, keys }, options);
}

/** A second signature over a file that is already signed, as an update at its end. */
export const signAgain = (pdf: Uint8Array, identity: Identity): Promise<Uint8Array> =>
  signBytes(
    append(
      pdf,
      `\n90 0 obj\n<</Type /Sig /SubFilter /adbe.pkcs7.detached\n${RANGE}\n/Contents <${'0'.repeat(CONTENTS)}>>>\nendobj\n%%EOF\n`,
    ),
    identity,
    {},
  );

/** Fills `/ByteRange` and `/Contents` of a saved file. */
async function signBytes(
  saved: Uint8Array,
  { certificate, keys }: Identity,
  options: SignOptions,
): Promise<Uint8Array> {
  let text = latin1(saved);
  const from = text.indexOf(`<${'0'.repeat(CONTENTS)}>`);
  const to = from + CONTENTS + 2;
  if (from < 0 || !text.includes(RANGE)) throw new Error('No room for a signature');
  const range = `/ByteRange [ 0 ${from} ${to} ${text.length - to} ]`;
  text = text.replace(RANGE, range.padEnd(RANGE.length));
  const data = fromLatin1(text.slice(0, from) + text.slice(to));

  const seal = (der: Uint8Array) => {
    const hex = Buffer.from(der).toString('hex');
    if (hex.length > CONTENTS) throw new Error('The signature is too long');
    return fromLatin1(`${text.slice(0, from)}<${hex.padEnd(CONTENTS, '0')}>${text.slice(to)}`);
  };
  if (options.subFilter === 'adbe.x509.rsa_sha1') {
    const key = createPrivateKey({
      key: Buffer.from(await crypto.subtle.exportKey('pkcs8', keys.privateKey)),
      format: 'der',
      type: 'pkcs8',
    });
    const signature = signWithKey('RSA-SHA1', data, key);
    return seal(new Uint8Array(new OctetString({ valueHex: own(signature) }).toBER(false)));
  }

  /** The old envelope format signs the SHA-1 of the file instead of the file. */
  const hashed = options.subFilter === 'adbe.pkcs7.sha1' && !options.noHashInside;
  const covered = hashed ? new Uint8Array(createHash('sha1').update(data).digest()) : data;
  const hash = options.hash ?? 'SHA-256';
  // A WebCrypto RSA key is bound to one hash.
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', keys.privateKey);
  const privateKey = await crypto.subtle.importKey('pkcs8', pkcs8, { ...RSA, hash }, false, [
    'sign',
  ]);
  const digest = await crypto.subtle.digest(hash, covered);
  const attribute = (type: string, value: unknown) => new Attribute({ type, values: [value] });
  const signerInfo = () =>
    new SignerInfo({
      version: 1,
      sid: new IssuerAndSerialNumber({
        issuer: certificate.issuer,
        serialNumber: certificate.serialNumber,
      }),
      signedAttrs: new SignedAndUnsignedAttributes({
        type: 0,
        attributes: [
          attribute(
            '1.2.840.113549.1.9.3',
            new ObjectIdentifier({ value: '1.2.840.113549.1.7.1' }),
          ),
          ...(options.timeOnlyInM
            ? []
            : [
                attribute(
                  '1.2.840.113549.1.9.5',
                  new UTCTime({ valueDate: options.signingTime ?? SIGNED_AT }),
                ),
              ]),
          attribute('1.2.840.113549.1.9.4', new OctetString({ valueHex: digest })),
        ],
      }),
    });
  const signerInfos = Array.from({ length: options.signers ?? 1 }, signerInfo);
  const signedData = new SignedData({
    version: 1,
    encapContentInfo: new EncapsulatedContentInfo({
      eContentType: '1.2.840.113549.1.7.1',
      ...(options.attached || hashed
        ? { eContent: new OctetString({ valueHex: own(covered) }) }
        : {}),
    }),
    signerInfos,
    certificates: [certificate, ...(options.chain ?? [])],
  });
  for (let i = 0; i < signerInfos.length; i++)
    await signedData.sign(privateKey, i, hash, own(covered));
  for (const s of signerInfos)
    s.signatureAlgorithm = new AlgorithmIdentifier({
      algorithmId: '1.2.840.113549.1.1.1',
      algorithmParams: new Null(),
    });
  const cms = new ContentInfo({
    contentType: '1.2.840.113549.1.7.2',
    content: signedData.toSchema(true),
  });
  return seal(new Uint8Array(cms.toSchema().toBER(false)));
}

/** Changes text without changing the length, as a forger would. */
export function replaceText(pdf: Uint8Array, from: string, to: string): Uint8Array {
  const text = latin1(pdf);
  if (from.length !== to.length || text.split(from).length !== 2) throw new Error('Not once');
  return fromLatin1(text.replace(from, to));
}
export const append = (pdf: Uint8Array, text: string) => fromLatin1(latin1(pdf) + text);
export const certificateFrom = (der: Uint8Array) =>
  new Certificate({ schema: fromBER(new Uint8Array(der).buffer).result });
