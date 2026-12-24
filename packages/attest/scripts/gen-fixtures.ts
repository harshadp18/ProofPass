/**
 * Writes the demo documents (SPEC §5.14.6): `pnpm --filter @proofpass/attest fixtures`.
 *
 * The private test keys stay outside the repository in `~/.proofpass/` (DV-41). With the same keys
 * the output is the same. Without them new keys are made and every file below is replaced.
 */
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import {
  append,
  drawMarksheet,
  importKeys,
  makeCertificate,
  replaceText,
  signPdf,
  type MarksheetText,
} from './marksheet-pdf';
import { drawLetter, encrypt, LETTER_PASSWORD, savePlain } from './aadhaar-letter';
import { buildBody, buildText, signBody, tamper, toText, type Person } from './aadhaar-payload';
import { DEMO_QR_KID } from '../src/trust/qr-issuers';
import { signQr } from './marksheet-qr';
import { DEGREE, DEGREE_CELLS, INCOME, LICENCE, LICENCE_CELLS, MARKSHEET_10 } from './locker-pages';
import { qrPng, textQrPng } from './png';

const KEYS = resolve(homedir(), '.proofpass');
const PACKAGE = resolve(import.meta.dirname, '..');
const DEMO = resolve(PACKAGE, '../../apps/platform/public/demo');

function testKey(name: string): KeyObject {
  const path = resolve(KEYS, name);
  if (!existsSync(path)) {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    mkdirSync(KEYS, { recursive: true });
    writeFileSync(path, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    console.log(`New test key: ${path}`);
  }
  return createPrivateKey(readFileSync(path));
}

const ONE: Person = {
  name: 'Demo Holder One',
  dob: '15-08-2001',
  gender: 'F',
  state: 'Maharashtra',
};
const TWO: Person = { name: 'Demo Holder Two', dob: '15-06-2007', gender: 'M', state: 'Karnataka' };

const key = testKey('aadhaar-test-key.pem');
const texts = {
  'aadhaar-holder-one': buildText(ONE, key),
  'aadhaar-holder-two': buildText(TWO, key),
  'aadhaar-tampered': toText(tamper(signBody(buildBody(TWO), key), '15-06-2007', '15-06-2001')),
  'aadhaar-stranger': buildText(ONE, testKey('aadhaar-stranger-key.pem')),
};

for (const dir of [DEMO, resolve(PACKAGE, 'certs/demo'), resolve(PACKAGE, 'test/fixtures')])
  mkdirSync(dir, { recursive: true });
writeFileSync(
  resolve(PACKAGE, 'certs/demo/aadhaar-test.pub.pem'),
  createPublicKey(key).export({ type: 'spki', format: 'pem' }),
);
// The unit tests read the texts, because decoding a picture needs a browser.
writeFileSync(
  resolve(PACKAGE, 'test/fixtures/aadhaar.json'),
  `${JSON.stringify(texts, null, 2)}\n`,
);
for (const [name, text] of Object.entries(texts)) {
  writeFileSync(resolve(DEMO, `${name}.png`), qrPng(text));
  console.log(`${name}.png (${text.length} digits)`);
}

// A whole page with a small code, as people have it.
const letter = await savePlain(await drawLetter(texts['aadhaar-holder-one']));
writeFileSync(resolve(DEMO, 'aadhaar-letter.pdf'), await letter.save({ useObjectStreams: false }));
writeFileSync(resolve(DEMO, 'aadhaar-letter-locked.pdf'), await encrypt(letter, LETTER_PASSWORD));

/** Signed marksheets of the invented "Demo State Board". */
const pkcs8 = (name: string) => testKey(name).export({ type: 'pkcs8', format: 'der' });
const rootKeys = await importKeys(pkcs8('marksheet-root-key.pem'));
const root = await makeCertificate({
  organisation: 'ProofPass Test PKI',
  commonName: 'ProofPass Demo Root CA',
  serial: 1,
  keys: rootKeys,
  ca: true,
});
const BOARD = { organisation: 'Demo State Board', commonName: 'Demo State Board Document Signer' };
const board = await makeCertificate({
  ...BOARD,
  serial: 2,
  keys: await importKeys(pkcs8('marksheet-board-key.pem')),
  issuer: root,
});
const person = await makeCertificate({
  commonName: 'Random Person',
  serial: 3,
  keys: await importKeys(pkcs8('marksheet-person-key.pem')),
  issuer: root,
});
const lookalike = await makeCertificate({
  ...BOARD,
  serial: 4,
  keys: await importKeys(pkcs8('marksheet-lookalike-key.pem')),
});

/** The test locker signs other kinds of documents, each in its own layout (DV-65). */
const locker = await makeCertificate({
  organisation: 'ProofPass Test Locker',
  commonName: 'ProofPass Test Locker Document Signer',
  serial: 5,
  keys: await importKeys(pkcs8('document-locker-key.pem')),
  issuer: root,
});

/**
 * An authority that the files below leave out, as many real ones do. The bridge knows it only from
 * `certs/demo/demo-sub-ca.crt`, which it loads together with the demo root.
 */
const subCa = await makeCertificate({
  organisation: 'ProofPass Test PKI',
  commonName: 'ProofPass Demo Sub CA',
  serial: 6,
  keys: await importKeys(pkcs8('marksheet-sub-ca-key.pem')),
  issuer: root,
  ca: true,
  keyUsage: 0x06,
});
const boardBelow = await makeCertificate({
  ...BOARD,
  serial: 7,
  keys: await importKeys(pkcs8('marksheet-board-key.pem')),
  issuer: subCa,
  keyUsage: 0xc0,
});
/** A company that is not in the list of signers: its files give no facts. */
const company = await makeCertificate({
  organisation: 'Example Trading Company',
  commonName: 'DS Example Trading Company 1',
  serial: 8,
  keys: await importKeys(pkcs8('marksheet-company-key.pem')),
  issuer: subCa,
  keyUsage: 0xc0,
});

const draw = (text?: MarksheetText) => drawMarksheet(text);
const good = await signPdf(await draw(), board);
const pdfs = {
  'marksheet-good': good,
  'marksheet-tampered': replaceText(good, '(Signature1)', '(Signature2)'),
  'marksheet-appended': append(good, '\n% added after signing\n'),
  'marksheet-unsigned': await (await draw()).save({ useObjectStreams: false }),
  'marksheet-personal-cert': await signPdf(await draw(), person),
  'marksheet-lookalike': await signPdf(await draw(), lookalike),
  // The old format of some boards: no envelope, and only the certificate of the signer.
  'marksheet-rsa-sha1': await signPdf(await draw(), boardBelow, {
    subFilter: 'adbe.x509.rsa_sha1',
    certificates: 'literal',
  }),
  'marksheet-company': await signPdf(await draw(), company),
  'locker-marksheet-10': await signPdf(await draw({ lines: MARKSHEET_10 }), locker),
  'locker-degree': await signPdf(await draw({ lines: DEGREE }), locker),
  'locker-licence': await signPdf(await draw({ lines: LICENCE }), locker),
  'locker-income': await signPdf(await draw({ lines: INCOME }), locker),
  // The layouts of DigiLocker itself, in two columns (DV-77).
  'locker-licence-locker': await signPdf(await draw({ cells: LICENCE_CELLS }), locker),
  'locker-licence-expired': await signPdf(
    await draw({
      cells: LICENCE_CELLS.map(([x, y, text]) => [x, y, text.replace('15-03-2045', '15-03-2024')]),
    }),
    locker,
  ),
  'locker-degree-nad': await signPdf(await draw({ cells: DEGREE_CELLS }), locker),
};
for (const [name, { certificate }] of [
  ['demo-root', root],
  ['demo-sub-ca', subCa],
] as const) {
  const der = Buffer.from(certificate.toSchema().toBER(false)).toString('base64');
  writeFileSync(
    resolve(PACKAGE, `certs/demo/${name}.crt`),
    `-----BEGIN CERTIFICATE-----\n${der.match(/.{1,64}/g)!.join('\n')}\n-----END CERTIFICATE-----\n`,
  );
}
for (const [name, bytes] of Object.entries(pdfs)) {
  writeFileSync(resolve(DEMO, `${name}.pdf`), bytes);
  console.log(`${name}.pdf (${bytes.length} bytes)`);
}

/** Pictures of a marksheet's QR code: one with a signature, and one that is only a link. */
const qrKey = testKey('marksheet-qr-key.pem');
writeFileSync(
  resolve(PACKAGE, 'certs/demo/marksheet-qr.pub.pem'),
  createPublicKey(qrKey).export({ type: 'spki', format: 'pem' }),
);
const signedQr = signQr(
  {
    name: 'Demo Holder Two',
    exam: 'Higher Secondary Certificate (Class XII)',
    level: 'CLASS_12',
    year: '2025',
    result: 'PASS',
    percentage: '81.50%',
  },
  qrKey,
  DEMO_QR_KID,
);
writeFileSync(resolve(DEMO, 'marksheet-qr-signed.png'), textQrPng(signedQr));
writeFileSync(
  resolve(DEMO, 'marksheet-qr-link.png'),
  textQrPng('https://board.example/verify?id=TEST-0000'),
);
