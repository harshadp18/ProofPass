/**
 * Collects the licensed authorities of the Indian PKI and the authorities below them, and writes
 * `src/trust/cca-store.generated.ts`. Run it by hand; the bridge never downloads a certificate.
 *
 *   pnpm --filter @proofpass/attest cca-store [folder with more certificates]
 *
 * A download address proves nothing (some of these servers even have a broken TLS chain). Only this
 * counts: the file is the certificate of an authority, and its signature leads, link by link, to a CCA
 * India root that is pinned in `src/trust/cca.ts`. Everything else is left out.
 *
 * Certificates from `certs/authorities/` (public, in git) and `private-samples/cca/` are read too. An
 * authority that is already in the store is checked again and stays, so a server that does not answer
 * today removes nothing. `--offline`: only these files and the store, no download.
 */
import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Certificate } from 'pkijs';
import { isAuthority, isIssuedBy, parseCertificate } from '../src/marksheet/chain';
import { readPdfSignature } from '../src/marksheet/pdf-signature';
import { CCA_CERTIFICATES } from '../src/trust/cca';
import { CCA_STORE } from '../src/trust/cca-store.generated';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const PACKAGE = resolve(import.meta.dirname, '..');
const SAMPLES = resolve(PACKAGE, '../../private-samples');
const OUT = resolve(PACKAGE, 'src/trust/cca-store.generated.ts');

const below = (base: string, files: string[]) => files.map((f) => base + f);
const ARCHIVE = 'https://web.archive.org/web';
const SIGNX = 'https://www.signxca.com/repository/aia/';
/** Pages with links to `.cer` files. */
const PAGES = [
  'root_certificate.html',
  'display_cert2022.php',
  'display_cert2022_SPL.php',
  'display_cert2015.php',
  'display_cert2014.php',
  'display_cert_under.php',
].map((p) => `https://cca.gov.in/${p}`);
const FILES = [
  ...below('https://www.vsign.in/vsign/repository/', [
    'verasysca2022.cer',
    'vsignca.cer',
    'vsignca2022-1.cer',
    'vsignsubca2022.cer',
    'VerasyseSignCA.cer',
    'VerasysSubCAeSign2022.cer',
    'VsignSubCAeSign2022.cer',
  ]),
  ...below('https://xtratrust.com/repository/', [
    'XtraTrust-CA-2014.cer',
    'XtraTrust-CA-2022.cer',
    'XtraTrust-Sub-CA-2014.cer',
    'XtraTrust-Sub-CA-2022.cer',
    'XtraTrustCA2022-1.cer',
    'XtraTrustSubCA2022.cer',
  ]),
  ...below('https://www.certificate.digital/repository/', [
    'Capricorn%20CA%202014.cer',
    'CapricornCA2022.cer',
    'CapricornSubCAforDocumentSignerDSC2022.cer',
    'CapricornSubCAforIndividualDSC2022.cer',
    'CapricornSubCAforOrganizationDSC2022.cer',
  ]),
  'https://www.esign.digital/repository/CapricornSubCAEsign2022.cer',
  ...below('https://idsignca.com/repository/certificates/', [
    'IDSignCA2014.cer',
    'IDSignCA2022.cer',
    'IDSignsubCAforConsumers2014.cer',
    'IDSignsubCAforConsumers2022.cer',
  ]),
  ...below('https://care4sign.com/repository/', [
    'Care4SignCA2022.cer',
    'Care4SignDSCSubCA2022.cer',
  ]),
  ...below('https://prodigisign.com/repository/', [
    'prodigisign_ca_2022.cer',
    'prodigisign_ca_dsc_2022.cer',
  ]),
  ...below('https://www.ncodesolutions.com/repository/', [
    'ncodeca14.der',
    'esignsubca24.der',
    'nesignca14-1.der',
    'ncodesplca.der',
  ]),
  'https://esign.cdac.in/esignWebsite/resources/assets/files/CDAC-CA.cer',
  ...below('https://www.safescryptnew.com/', [
    'SafeScryptCA2022.cer',
    'SafeScryptDocSigner2022.cer',
    'SafeScryptClass3Organization2022.cer',
    'SafeScryptClass3Individual2022.cer',
    'SafeScryptAuthSignatory2022.cer',
    'SafeScryptClass3RA2022.cer',
    'SafeScryptDGFT2022.cer',
    'SafeScryptIncomeTax2022.cer',
  ]),
  'https://www.safescrypt.com/drupal/download/SafeScryptCA2014.cer',
  'https://www.safescrypt.com/drupal/download/SafeScryptCA2014_subCAs.zip',
  ...below(SIGNX, [
    'SignXDocumentSigner.cer',
    'SignXClass3Organization.cer',
    'SignXClass3Individual.cer',
  ]),
  // The server of the authority does not give these files any more.
  `${ARCHIVE}/20240505213443id_/${SIGNX}SignX%20sub-CA%20for%20Document%20Signer%202022.cer`,
  `${ARCHIVE}/20240505213444id_/${SIGNX}SignX%20sub-CA%20for%20Class%203%20Organization%202022.cer`,
  `${ARCHIVE}/20240505213442id_/${SIGNX}SignX%20sub-CA%20for%20Class%203%20Authorized%20Signatory%202022.cer`,
  `${ARCHIVE}/20240505213445id_/${SIGNX}SignX%20sub-CA%20for%20Class%203%20Individual%202022.cer`,
];

interface Candidate {
  certificate: Certificate;
  x509: X509Certificate;
  source: string;
}
const candidates = new Map<string, Candidate>();

/** DER, PEM, or base64 without the `BEGIN CERTIFICATE` line. */
function toX509(bytes: Buffer): X509Certificate | null {
  const text = bytes.toString('latin1').replace(/\s/g, '');
  for (const form of [
    bytes,
    ...(/^MII[A-Za-z0-9+/]+=*$/.test(text) ? [Buffer.from(text, 'base64')] : []),
  ])
    try {
      return new X509Certificate(form);
    } catch {
      // Not this form.
    }
  return null;
}
function add(bytes: Buffer, source: string): boolean {
  const x509 = toX509(bytes);
  if (!x509) return false;
  const { fingerprint256 } = x509;
  if (!candidates.has(fingerprint256))
    candidates.set(fingerprint256, { certificate: parseCertificate(x509.raw), x509, source });
  return true;
}
function addFolder(folder: string, source: (file: string) => string) {
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) addFolder(path, source);
    else add(readFileSync(path), source(name));
  }
}

async function get(url: string): Promise<Buffer | null> {
  try {
    const response = await fetch(url, {
      headers: { 'user-agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(40_000),
    });
    return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
async function download(url: string) {
  if (process.argv.includes('--offline')) return;
  const bytes = await get(url);
  if (!bytes) return console.log(`no answer: ${url}`);
  if (!url.endsWith('.zip')) {
    if (!add(bytes, url)) console.log(`no certificate: ${url}`);
    return;
  }
  const folder = mkdtempSync(join(tmpdir(), 'cca-store-'));
  try {
    writeFileSync(join(folder, 'files.zip'), bytes);
    // The `tar` of Windows and macOS also reads zip files.
    const tar = process.platform === 'win32' ? 'C:/Windows/System32/tar.exe' : 'tar';
    execFileSync(tar, ['-xf', 'files.zip'], { cwd: folder });
    rmSync(join(folder, 'files.zip'));
    addFolder(folder, () => url);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

for (const { file } of CCA_CERTIFICATES)
  add(readFileSync(resolve(PACKAGE, 'certs/cca', file)), `certs/cca/${file}`);
for (const { der, source } of CCA_STORE) add(Buffer.from(der, 'base64'), source);
addFolder(resolve(PACKAGE, 'certs/authorities'), (file) => `certs/authorities/${file}`);
const offline = process.argv.includes('--offline');
for (const page of offline ? [] : PAGES) {
  const html = (await get(page))?.toString('utf8') ?? '';
  const links = [...html.matchAll(/href="([^"]+\.cer)"/gi)].map((m) => new URL(m[1]!, page).href);
  if (links.length === 0) console.log(`no links: ${page}`);
  for (const link of new Set(links)) await download(link);
}
for (const file of offline ? [] : FILES) await download(file);
const more = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
if (more) addFolder(resolve(process.env.INIT_CWD ?? '.', more), (file) => `by hand: ${file}`);
const byHand = join(SAMPLES, 'cca');
if (existsSync(byHand)) addFolder(byHand, (file) => `by hand: ${file}`);

/** What the sample files hold. Only authorities are kept, never the certificate of a signer. */
if (existsSync(SAMPLES))
  for (const [i, name] of readdirSync(SAMPLES)
    .sort()
    .filter((file) => statSync(join(SAMPLES, file)).isFile())
    .entries()) {
    const read = await readPdfSignature(readFileSync(join(SAMPLES, name)));
    if (!read.signer) continue;
    for (const c of read.embedded)
      if (isAuthority(c)) add(Buffer.from(c.toSchema().toBER(false)), `sample file ${i + 1}`);
    const { infoAccess } = new X509Certificate(Buffer.from(read.signer.toSchema().toBER(false)));
    for (const [, url] of (infoAccess ?? '').matchAll(/CA Issuers - URI:(\S+)/g))
      await download(url!);
  }

const roots = CCA_CERTIFICATES.map(({ id, file }) => ({
  id,
  certificate: parseCertificate(
    new X509Certificate(readFileSync(resolve(PACKAGE, 'certs/cca', file))).raw,
  ),
}));
const kept = new Map<string, Candidate & { rootId: string }>();
const isRoot = (c: Candidate) =>
  CCA_CERTIFICATES.some((r) => r.sha256.toUpperCase() === c.x509.fingerprint256);
/** Link by link: first what a root signed, then what those signed, until nothing is added. */
for (let before = -1; before < kept.size;) {
  before = kept.size;
  for (const [id, c] of candidates) {
    if (kept.has(id) || isRoot(c) || !isAuthority(c.certificate)) continue;
    const issuer =
      roots.find((r) => isIssuedBy(c.certificate, r.certificate))?.id ??
      [...kept.values()].find((k) => isIssuedBy(c.certificate, k.certificate))?.rootId;
    if (issuer) kept.set(id, { ...c, rootId: issuer });
  }
}

const quote = (s: string) => `'${s.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const nameOf = (name: string) => /^CN=(.*)$/m.exec(name)?.[1] ?? name.replaceAll('\n', ', ');
const day = (date: string) => new Date(date).toISOString().slice(0, 10);
const entries = [...kept.values()]
  .sort((a, b) => nameOf(a.x509.subject).localeCompare(nameOf(b.x509.subject), 'en'))
  .map(
    ({ x509, source, rootId }) => `  {
    subject: ${quote(nameOf(x509.subject))},
    issuer: ${quote(nameOf(x509.issuer))},
    rootId: '${rootId}',
    from: '${day(x509.validFrom)}',
    to: '${day(x509.validTo)}',
    sha256: '${x509.fingerprint256.replaceAll(':', '').toLowerCase()}',
    source: ${quote(source)},
    der: '${x509.raw.toString('base64')}',
  },`,
  );
writeFileSync(
  OUT,
  `// Generated by scripts/build-cca-store.ts. Do not edit.
/* prettier-ignore */
export const CCA_STORE: readonly {
  subject: string;
  issuer: string;
  /** The pinned root of \`cca.ts\` at the end of its chain. */
  rootId: string;
  from: string;
  to: string;
  sha256: string;
  source: string;
  /** Base64. */
  der: string;
}[] = [
${entries.join('\n')}
];
`,
);
for (const k of kept.values())
  console.log(`kept: ${nameOf(k.x509.subject)} <- ${nameOf(k.x509.issuer)}`);
console.log(`${kept.size} authorities kept, ${candidates.size - kept.size} files left out`);
