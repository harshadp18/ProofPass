/** Certificate chain and signer allow-list, steps 8 and 9 of SPEC §5.14.3. */
import { fromBER } from 'asn1js';
import { BasicConstraints, Certificate, CertificateChainValidationEngine } from 'pkijs';
import type { PdfRoot } from '../trust/pdf-roots';
import type { PdfSigner } from '../trust/signers';

const COMMON_NAME = '2.5.4.3';
const ORGANISATION = '2.5.4.10';
const BASIC_CONSTRAINTS = '2.5.29.19';
const KEY_USAGE = '2.5.29.15';
const KEY_CERT_SIGN = 0x04;

const derOf = (c: Certificate) => Buffer.from(c.toSchema().toBER(false));

export function parseCertificate(der: Uint8Array): Certificate {
  const { offset, result } = fromBER(new Uint8Array(der).buffer);
  if (offset === -1) throw new Error('Not a certificate');
  return new Certificate({ schema: result });
}

/** Only a certificate that says so may sign another one: a personal certificate may not. */
function mayIssue(c: Certificate): boolean {
  const extension = (id: string) => c.extensions?.find((e) => e.extnID === id)?.parsedValue;
  const constraints: unknown = extension(BASIC_CONSTRAINTS);
  if (!(constraints instanceof BasicConstraints) || !constraints.cA) return false;
  const usage = extension(KEY_USAGE) as { valueBlock: { valueHexView: Uint8Array } } | undefined;
  return !usage || ((usage.valueBlock.valueHexView[0] ?? 0) & KEY_CERT_SIGN) !== 0;
}

/** The pinned root at the end of a valid chain, or `null`. */
export async function findRoot(
  signer: Certificate,
  embedded: readonly Certificate[],
  roots: readonly PdfRoot[],
  checkDate: Date,
): Promise<PdfRoot | null> {
  const signerDer = derOf(signer);
  try {
    const between = new Map(
      [
        ...embedded,
        ...roots.flatMap((r) => r.intermediates ?? []).map((der) => parseCertificate(der)),
      ].map((c) => [derOf(c).toString('hex'), c]),
    );
    between.delete(signerDer.toString('hex'));
    const result = await new CertificateChainValidationEngine({
      trustedCerts: roots.map((r) => parseCertificate(r.raw)),
      // The engine validates the last certificate of this list.
      certs: [...between.values(), signer],
      checkDate,
    }).verify();
    const path = result.certificatePath ?? [];
    if (!result.result || path.length < 2 || !derOf(path[0]!).equals(signerDer)) return null;
    if (!path.slice(1).every(mayIssue)) return null;
    const last = derOf(path.at(-1)!);
    return roots.find((r) => last.equals(r.raw)) ?? null;
  } catch {
    return null;
  }
}

/** The one value of a field of a name; `null` when it is missing or given twice. */
function nameField(name: Certificate['subject'], oid: string): string | null {
  const values = name.typesAndValues.filter((t) => t.type === oid);
  return values.length === 1 ? String(values[0]!.value.valueBlock.value) : null;
}
export const organisationOf = (c: Certificate) => nameField(c.subject, ORGANISATION);
export const commonNameOf = (c: Certificate) => nameField(c.subject, COMMON_NAME);

export async function fingerprintOf(c: Certificate): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(derOf(c)));
  return Buffer.from(digest).toString('hex');
}

/** The entry of this signer under `root`; without a root, an entry that pins exactly this certificate. */
export async function findSigner(
  signer: Certificate,
  root: PdfRoot | null,
  signers: readonly PdfSigner[],
): Promise<PdfSigner | null> {
  const organisation = organisationOf(signer);
  const commonName = commonNameOf(signer);
  const sha256 = await fingerprintOf(signer);
  return (
    signers.find(
      (s) =>
        (s.rootId === undefined || s.rootId === root?.id) &&
        s.organisation === organisation &&
        s.commonName === commonName &&
        // The chain to the root is verified, so the name of the issuer is the real one.
        (s.rootId === undefined ||
          !s.issuerCommonName ||
          s.issuerCommonName === nameField(signer.issuer, COMMON_NAME)) &&
        (!s.sha256 || s.sha256.replaceAll(':', '').toLowerCase() === sha256),
    ) ?? null
  );
}

export const isValidAt = (c: Certificate, at: Date): boolean =>
  c.notBefore.value <= at && at <= c.notAfter.value;
