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
import { buildBody, buildText, signBody, tamper, toText, type Person } from './aadhaar-payload';
import { qrPng } from './png';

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
