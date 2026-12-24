/**
 * Shows who signed a PDF, for `src/trust/signers.ts` (SPEC §5.14.5, TA-13). Run it on this computer
 * with a genuine file from DigiLocker or the board. It prints nothing of the marksheet itself.
 *
 *   pnpm --filter @proofpass/attest inspect <file.pdf>            who signed it
 *   pnpm --filter @proofpass/attest inspect <file.pdf> --issuer   only the issuer of the certificate
 *   pnpm --filter @proofpass/attest inspect <file.pdf> --layout   the text with every value masked
 *   pnpm --filter @proofpass/attest inspect <file.pdf> --fields   which fields are found, without values
 */
import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CLAIM_NAMES, VCT_DISPLAY_NAMES } from '@proofpass/core';
import type { Certificate } from 'pkijs';
import { commonNameOf, fingerprintOf, findRoot, organisationOf } from '../src/marksheet/chain';
import { verifyDocumentPdf } from '../src/documents/index';
import { checkPdfSignature } from '../src/marksheet/pdf-signature';
import { extractText } from '../src/marksheet/text';
import { loadPdfRoots } from '../src/trust/pdf-roots';
import { maskText } from './mask-text';

const [path, mode] = process.argv.slice(2);
if (!path) throw new Error('Give the path of a PDF');
// pnpm runs a script in the folder of the package.
const pdf = new Uint8Array(readFileSync(resolve(process.env.INIT_CWD ?? '.', path)));
const text = Buffer.from(pdf).toString('latin1');
const signature = await checkPdfSignature(pdf);

if (mode === '--layout') {
  const content = signature.ok ? await extractText(pdf) : null;
  console.log(content === null ? 'No readable text, or no valid signature' : maskText(content));
} else if (mode === '--issuer') {
  if (!signature.ok) console.log(`Result: ${signature.reason}`);
  else {
    const certificate = new X509Certificate(Buffer.from(signature.signer.toSchema().toBER(false)));
    console.log(
      `Issuer:\n${certificate.issuer}\nIssuer certificate:\n${certificate.infoAccess ?? 'no address'}`,
    );
  }
} else if (mode === '--fields') await showFields();
else await showSigner();

function pinnedRoots() {
  return loadPdfRoots((file) => readFileSync(resolve(import.meta.dirname, '../certs', file)), {
    trustDemoCa: true,
  });
}

async function showFields() {
  const result = await verifyDocumentPdf(pdf, pinnedRoots());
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

async function showSigner() {
  console.log(`/SubFilter:   ${[...text.matchAll(/\/SubFilter\s*\/([\w.]+)/g)].map((m) => m[1])}`);
  console.log(`Signatures:   ${[...text.matchAll(/\/ByteRange\s*\[/g)].length}`);

  if (!signature.ok) console.log(`Result:       ${signature.reason}`);
  else {
    const { signer, signedData, signingTime } = signature;
    const roots = pinnedRoots();
    const embedded = (signedData.certificates ?? []).filter(
      (c): c is Certificate => 'subjectPublicKeyInfo' in c,
    );
    const root = await findRoot(signer, embedded, roots, signingTime ?? new Date());
    console.log('Result:       the signature matches the content');
    console.log(`Organisation: ${organisationOf(signer)}`);
    console.log(`Common name:  ${commonNameOf(signer)}`);
    console.log(`Root:         ${root?.id ?? 'none of the pinned roots'}`);
    console.log(`SHA-256:      ${await fingerprintOf(signer)}`);
    console.log(
      `Certificates: ${embedded.length} in the file, signed ${signingTime?.toISOString()}`,
    );
  }
}
