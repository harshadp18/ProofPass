/** Certificate chain and signer of a PDF, steps 8 and 9 of SPEC §5.14.3. Nothing here uses the network. */
import { createHash, X509Certificate } from 'node:crypto';
import { fromBER } from 'asn1js';
import { BasicConstraints, Certificate, CertificatePolicies } from 'pkijs';
import type { PdfRoot } from '../trust/pdf-roots';

const COMMON_NAME = '2.5.4.3';
const SERIAL_NUMBER = '2.5.4.5';
const ORGANISATION = '2.5.4.10';
const BASIC_CONSTRAINTS = '2.5.29.19';
const KEY_USAGE = '2.5.29.15';
const POLICIES = '2.5.29.32';
/** CCA India: certificate of an organisation for signing documents by machine. */
export const DOCUMENT_SIGNER = '2.16.356.100.10.1';

/** First byte of the key usage. */
const DIGITAL_SIGNATURE = 0x80;
const NON_REPUDIATION = 0x40;
const KEY_CERT_SIGN = 0x04;

/** SHA-256, SHA-384 and SHA-512 with RSA, RSA-PSS and ECDSA. A certificate is never accepted with SHA-1. */
const CERTIFICATE_SIGNATURES = [
  ...['10', '11', '12', '13'].map((n) => `1.2.840.113549.1.1.${n}`),
  ...['2', '3', '4'].map((n) => `1.2.840.10045.4.3.${n}`),
];
/** Steps from the signer up to and with the root. */
const MAX_DEPTH = 5;

const derOf = (c: Certificate) => Buffer.from(c.toSchema().toBER(false));
/** One object per certificate: the store is large and is searched on every step of a chain. */
const nativeForms = new WeakMap<Certificate, X509Certificate>();
function nativeOf(c: Certificate): X509Certificate {
  const known = nativeForms.get(c) ?? new X509Certificate(derOf(c));
  nativeForms.set(c, known);
  return known;
}
const parsedForms = new WeakMap<Uint8Array, Certificate>();
function parseOnce(der: Uint8Array): Certificate {
  const known = parsedForms.get(der) ?? parseCertificate(der);
  parsedForms.set(der, known);
  return known;
}

export function parseCertificate(der: Uint8Array): Certificate {
  const { offset, result } = fromBER(new Uint8Array(der).buffer);
  if (offset === -1) throw new Error('Not a certificate');
  return new Certificate({ schema: result });
}

const extension = (c: Certificate, id: string): unknown =>
  c.extensions?.find((e) => e.extnID === id)?.parsedValue;

/** `null`: the certificate does not limit its use. */
function keyUsageOf(c: Certificate): number | null {
  const usage = extension(c, KEY_USAGE) as
    { valueBlock?: { valueHexView: Uint8Array } } | undefined;
  return usage ? (usage.valueBlock?.valueHexView[0] ?? 0) : null;
}

/** Only a certificate that says so may sign another one: a personal certificate may not. */
export function isAuthority(c: Certificate): boolean {
  const constraints = extension(c, BASIC_CONSTRAINTS);
  if (!(constraints instanceof BasicConstraints) || !constraints.cA) return false;
  const usage = keyUsageOf(c);
  return usage === null || (usage & KEY_CERT_SIGN) !== 0;
}

/** How many authorities may stand between this one and the signer. */
function pathLengthOf(c: Certificate): number {
  const constraints = extension(c, BASIC_CONSTRAINTS);
  const limit = constraints instanceof BasicConstraints ? constraints.pathLenConstraint : undefined;
  return typeof limit === 'number' ? limit : Infinity;
}

export function maySignDocuments(c: Certificate): boolean {
  const usage = keyUsageOf(c);
  return usage === null || (usage & (DIGITAL_SIGNATURE | NON_REPUDIATION)) !== 0;
}

export const isValidAt = (c: Certificate, at: Date): boolean =>
  c.notBefore.value <= at && at <= c.notAfter.value;

/**
 * Did `issuer` sign `c`? The names and the key identifier are compared first (`checkIssued`), then the
 * signature itself: two authorities can have the same name.
 */
export function isIssuedBy(c: Certificate, issuer: Certificate): boolean {
  if (!CERTIFICATE_SIGNATURES.includes(c.signatureAlgorithm.algorithmId)) return false;
  try {
    const child = nativeOf(c);
    const parent = nativeOf(issuer);
    return child.checkIssued(parent) && child.verify(parent.publicKey);
  } catch {
    return false;
  }
}

export type Chain =
  | { root: PdfRoot }
  /**
   * `missing`: name of the last authority that we do not have, when that is the problem. `address`: where
   * the certificate below it says that the file of this authority is. Nothing is downloaded from there.
   */
  | { root: null; missing: string | null; address: string | null };

/** "CA Issuers" of a certificate. Only a plain web address, because the text comes from an untrusted file. */
function issuerAddressOf(c: Certificate): string | null {
  try {
    const found = /CA Issuers - URI:(\S+)/.exec(nativeOf(c).infoAccess ?? '')?.[1];
    return found && /^https?:\/\/[\w.-]+(?::\d+)?\/[\w./%~-]{1,200}$/.test(found) ? found : null;
  } catch {
    return null;
  }
}

/** From the signer over any number of authorities, up to the limit, to a pinned root. */
export function buildChain(
  signer: Certificate,
  embedded: readonly Certificate[],
  roots: readonly PdfRoot[],
  at: Date,
): Chain {
  const anchors = roots.map((root) => ({ root, certificate: parseOnce(root.raw) }));
  const authorities = [
    ...embedded,
    ...roots.flatMap((r) => r.intermediates ?? []).map(parseOnce),
  ].filter((c) => isAuthority(c));
  let missing: { depth: number; name: string | null; address: string | null } | undefined;

  /** `below`: authorities under this step. */
  const climb = (c: Certificate, below: number, seen: readonly string[]): PdfRoot | null => {
    if (!isValidAt(c, at)) return null;
    for (const { root, certificate } of anchors)
      if (
        isValidAt(certificate, at) &&
        pathLengthOf(certificate) >= below &&
        isIssuedBy(c, certificate)
      )
        return root;
    const issuers = authorities.filter((a) => !seen.includes(fingerprint(a)) && isIssuedBy(c, a));
    // A self-signed certificate can have the name of a person, so it is not reported.
    if (issuers.length === 0 && (missing?.depth ?? -1) < below)
      missing = c.issuer.isEqual(c.subject)
        ? { depth: below, name: null, address: null }
        : { depth: below, name: issuerNameOf(c), address: issuerAddressOf(c) };
    if (below + 1 >= MAX_DEPTH) return null;
    for (const issuer of issuers) {
      if (pathLengthOf(issuer) < below) continue;
      const root = climb(issuer, below + 1, [...seen, fingerprint(issuer)]);
      if (root) return root;
    }
    return null;
  };
  const root = climb(signer, 0, [fingerprint(signer)]);
  return root
    ? { root }
    : { root: null, missing: missing?.name ?? null, address: missing?.address ?? null };
}

/** The pinned root at the end of a valid chain, or `null`. */
export async function findRoot(
  signer: Certificate,
  embedded: readonly Certificate[],
  roots: readonly PdfRoot[],
  at: Date,
): Promise<PdfRoot | null> {
  return buildChain(signer, embedded, roots, at).root;
}

/** The one value of a field of a name; `null` when it is missing or given twice. */
function nameField(name: Certificate['subject'], oid: string): string | null {
  const values = name.typesAndValues.filter((t) => t.type === oid);
  return values.length === 1 ? String(values[0]!.value.valueBlock.value) : null;
}
export const organisationOf = (c: Certificate) => nameField(c.subject, ORGANISATION);
export const commonNameOf = (c: Certificate) => nameField(c.subject, COMMON_NAME);
export const issuerNameOf = (c: Certificate) => nameField(c.issuer, COMMON_NAME);
/** CCA India: hash of the PAN of the organisation. */
export const subjectSerialOf = (c: Certificate) => nameField(c.subject, SERIAL_NUMBER);

export function isDocumentSigner(c: Certificate): boolean {
  const policies = extension(c, POLICIES);
  return (
    policies instanceof CertificatePolicies &&
    policies.certificatePolicies.some((p) => p.policyIdentifier === DOCUMENT_SIGNER)
  );
}

const fingerprint = (c: Certificate) => createHash('sha256').update(nativeOf(c).raw).digest('hex');
export const fingerprintOf = async (c: Certificate): Promise<string> => fingerprint(c);
