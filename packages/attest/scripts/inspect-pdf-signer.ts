/**
 * Shows why a signed PDF passes or fails, for `src/trust/signers.ts` and `build-cca-store.ts` (SPEC
 * §5.14.5, TA-13). Run it on this computer with genuine files. It prints nothing of a document itself,
 * and the common name of a signer only when the certificate belongs to an organisation's machine.
 *
 *   pnpm --filter @proofpass/attest inspect                       one row for each file in private-samples/
 *   pnpm --filter @proofpass/attest inspect <file.pdf | folder>   the same for one file or folder
 *   pnpm --filter @proofpass/attest inspect <file.pdf> --issuer   only the issuer of the certificate
 *   pnpm --filter @proofpass/attest inspect <file.pdf> --layout   the text with every value masked
 *   pnpm --filter @proofpass/attest inspect <file.pdf> --fields   which fields are found, without values
 */
import { X509Certificate } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CLAIM_NAMES, VCT_DISPLAY_NAMES } from '@proofpass/core';
import { verifyDocumentPdf } from '../src/documents/index';
import {
  buildChain,
  commonNameOf,
  fingerprintOf,
  isDocumentSigner,
  issuerNameOf,
  organisationOf,
} from '../src/marksheet/chain';
import { readPdfSignature } from '../src/marksheet/pdf-signature';
import { extractText } from '../src/marksheet/text';
import { loadPdfRoots } from '../src/trust/pdf-roots';
import { levelOf } from '../src/trust/signers';
import { maskText } from './mask-text';

const args = process.argv.slice(2);
const mode = args.find((a) => a.startsWith('--'));
const given = args.find((a) => !a.startsWith('--'));
// pnpm runs a script in the folder of the package.
const path = given
  ? resolve(process.env.INIT_CWD ?? '.', given)
  : resolve(import.meta.dirname, '../../../private-samples');
const roots = loadPdfRoots((file) => readFileSync(resolve(import.meta.dirname, '../certs', file)), {
  trustDemoCa: true,
});
const files = !existsSync(path)
  ? []
  : statSync(path).isDirectory()
    ? readdirSync(path)
        .sort()
        .map((name) => join(path, name))
        .filter((file) => statSync(file).isFile())
    : [path];

const COLUMNS = [
  'file',
  'SubFilter',
  'digest',
  'signatures',
  'covers whole file',
  'certificates embedded',
  'signer O',
  'document-signer OID',
  'signer CN',
  'issuer CN',
  'AIA caIssuers',
  'certificate dates',
  'signing time',
  'chain result',
  'level',
  'text layout result',
  'first failing step',
  'certificate SHA-256',
];

if (files.length === 0) console.log('There are no files to check.');
else if (!mode) {
  console.log(COLUMNS.join(' | '));
  for (const [i, file] of files.entries()) console.log((await rowOf(i + 1, file)).join(' | '));
} else
  for (const file of files) {
    const pdf = new Uint8Array(readFileSync(file));
    if (mode === '--layout') await showLayout(pdf);
    else if (mode === '--issuer') await showIssuer(pdf);
    else if (mode === '--fields') await showFields(pdf);
    else throw new Error(`Unknown: ${mode}`);
  }

/** The file has a number and not its name, which can be the name of a person. */
async function rowOf(number: number, file: string): Promise<(string | number)[]> {
  try {
    const pdf = new Uint8Array(readFileSync(file));
    const facts = await readPdfSignature(pdf);
    const { signer } = facts;
    const yesNo = (b: boolean) => (b ? 'yes' : 'no');
    let certificate: string[] = Array(9).fill('-');
    if (signer) {
      const at = facts.signingTime && facts.signingTime <= new Date() ? facts.signingTime : null;
      const chain = buildChain(signer, facts.embedded, roots, at ?? new Date());
      const native = new X509Certificate(Buffer.from(signer.toSchema().toBER(false)));
      const selfSigned = native.issuer === native.subject;
      const machine = isDocumentSigner(signer);
      certificate = [
        organisationOf(signer) ?? 'none',
        yesNo(machine),
        machine ? (commonNameOf(signer) ?? 'none') : 'not printed',
        selfSigned ? 'self-signed' : (issuerNameOf(signer) ?? 'none'),
        [...(native.infoAccess ?? '').matchAll(/CA Issuers - URI:(\S+)/g)]
          .map((m) => m[1])
          .join(' ') || 'none',
        `${native.validFrom} to ${native.validTo}`,
        facts.signingTime?.toISOString() ?? 'none',
        chain.root?.id ?? `not found: ${('missing' in chain && chain.missing) || 'no name'}`,
        chain.root ? String(levelOf(signer, chain.root.evidence).level) : '-',
      ];
    }
    const result = await verifyDocumentPdf(pdf, roots);
    return [
      number,
      facts.format ?? 'none',
      facts.digest ?? '-',
      facts.signatures,
      yesNo(facts.coversFile),
      facts.embedded.length,
      ...certificate,
      'claims' in result ? VCT_DISPLAY_NAMES[result.vct] : '-',
      result.reason === 'OK' ? 'none' : result.reason,
      signer && isDocumentSigner(signer) ? await fingerprintOf(signer) : '-',
    ];
  } catch (e) {
    // Only the kind of the error: its message could hold a part of the file.
    return [number, `could not be read (${e instanceof Error ? e.name : 'error'})`];
  }
}

async function showLayout(pdf: Uint8Array) {
  const { result } = await readPdfSignature(pdf);
  const text = result.ok ? await extractText(pdf) : null;
  console.log(text === null ? 'No readable text, or no valid signature' : maskText(text));
}

async function showIssuer(pdf: Uint8Array) {
  const { result } = await readPdfSignature(pdf);
  if (!result.ok) return console.log(`Result: ${result.reason}`);
  const certificate = new X509Certificate(Buffer.from(result.signer.toSchema().toBER(false)));
  console.log(
    `Issuer:\n${certificate.issuer}\nIssuer certificate:\n${certificate.infoAccess ?? 'no address'}`,
  );
}

async function showFields(pdf: Uint8Array) {
  const result = await verifyDocumentPdf(pdf, roots);
  console.log(`Result: ${result.reason}`);
  if (!('claims' in result)) return;
  console.log(`credential: ${VCT_DISPLAY_NAMES[result.vct]}`);
  // Only what kind of document it is; no value of the person.
  if ('documentType' in result.claims) console.log(`type: ${result.claims.documentType}`);
  for (const name of CLAIM_NAMES[result.vct])
    console.log(`${name}: ${name in result.claims ? 'found' : 'missing'}`);
  if ('passedClass12' in result.claims)
    console.log(`passed class 12: ${result.claims.passedClass12 ? 'yes' : 'no'}`);
}
