// Downloads Indian CA and sub-CA certificates and checks every one up to a CCA India root.
// Run from the ProofPass folder:   node docs\tools\get-ca-certs.mjs
// Needs Node 20+ and curl (built into Windows 10/11). Writes only to private-samples/cca.
import { X509Certificate } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const DIR = process.argv[2] ?? join("private-samples", "cca");
const CCA = "https://cca.gov.in/cca/sites/default/files/files/";
const EM = "https://www.e-mudhra.com/Repository/cacerts/";
const RJ = "http://repository.rajasthan.gov.in/certificate/";
const PR = "https://egov.proteantech.in/esign/repository/";
const CV = "https://esign.cdslindia.com/ca/";
const SS = "https://www.speedsignca.com/repository/";

let FILES = [
  ["root-cca-india-2022", CCA + "CCAIndia2022.cer"],
  // licensed CAs
  ["safescrypt-ca", CCA + "Sify%20Safecrypt%20CA%202022.cer"],
  ["emudhra-ca", CCA + "e-Mudhra%20CA%202022.cer"],
  ["pantasign-ca", CCA + "PantaSign_CA_2022.cer"],
  ["rajcomp-ca", CCA + "RajComp%20CA%202022.cer"],
  ["csc-ca", CCA + "CSC_CA_2022.cer"],
  ["cdsl-ca", CCA + "CDSL%20Ventures%20Limited%20CA.cer"],
  ["cdsl-ca-1", CCA + "CDSL_CA_2022.cer"],
  ["protean-ca", CCA + "Protean%20eGov%20CA.cer"],
  ["speedsign-ca", CCA + "Speed_Sign_2022.cer"],
  ["cdac-ca", CCA + "CDAC%20CA.cer"],
  ["prodigisign-ca", CCA + "ProDigiSign-CA-2022.cer"],
  ["capricorn-ca", CCA + "Capricorn%20CA%202022.cer"],
  ["ncode-ca", CCA + "nCode%20Solutions%20CA%202022.cer"],
  ["verasys-ca", CCA + "Verasys%20CA%202022.cer"],
  ["signx-ca", CCA + "SignX%20CA%202022.cer"],
  ["care4sign-ca", CCA + "Care4sign-CA-2022.cer"],
  ["xtratrust-ca", CCA + "XtratrustCA2022.cer"],
  ["idsign-ca", CCA + "IDSign_CA_2022.cer"],
  // sub-CAs: these sign the certificates found inside PDFs
  ["safescrypt-sub-docsigner", "https://www.safescryptnew.com/SafeScryptDocSigner2022.cer"],
  ["prodigisign-sub-dsc", "https://prodigisign.com/repository/prodigisign_ca_dsc_2022.cer"],
  ["emudhra-sub-docsigner-class2", EM + "emcl2ds2022.crt"],
  ["emudhra-sub-docsigner-class3", EM + "emcl3ds2022.crt"],
  ["emudhra-sub-organisation", EM + "emcl3org2022.crt"],
  ["rajcomp-sub-docsigner", RJ + "DocSigner2022.cer"],
  ["rajcomp-sub-organisation", RJ + "Class3Org2022.cer"],
  ["speedsign-sub-dsc", SS + "SpeedSignDSCSubCA2022.cer"],
  ["protean-sub", PR + "Protean-eGov-Sub-CA.cer"],
  ["cdsl-ca-1-own-site", CV + "CDSLVenturesLimitedCA2022-1.cer"],
];
// Pages with certificate links whose exact addresses we could not confirm.
let PAGES = [
  ["csc", "https://www.cscdigisign.in/Repository"],
  ["cdac", "https://esign.cdac.in/ca"],
];
let WANTED = [
  ["e-Mudhra", /e-?mudhra/i, /document signer/i],
  ["PantaSign", /pantasign/i, /sub.?ca/i],
  ["RajComp", /rajcomp/i, /document signer/i],
  ["CSC", /\bCSC\b/, /document signer/i],
  ["CDSL", /cdsl/i, null],
  ["Protean", /protean/i, null],
  ["Speed Sign", /speed ?sign/i, /sub.?ca/i],
  ["C-DAC", /c-?dac/i, null],
  ["SafeScrypt", /safescrypt/i, /document signer/i],
  ["ProDigiSign", /prodigisign/i, /sub.?ca/i],
];
if (process.env.CA_TEST) ({ FILES, PAGES } = JSON.parse(readFileSync(process.env.CA_TEST, "utf8")));

mkdirSync(DIR, { recursive: true });
const curl = (url) => execFileSync(process.platform === "win32" ? "curl.exe" : "curl",
  ["-fsSL", "--retry", "1", "--connect-timeout", "15", "--max-time", "40", "--max-filesize", "3000000", url],
  { maxBuffer: 4e6, stdio: ["ignore", "pipe", "ignore"] });

function parse(buf) {
  const text = buf.toString("latin1");
  const pem = text.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
  const tries = pem ?? [buf];
  // some sites serve bare base64 without the BEGIN line
  if (!pem && /^[A-Za-z0-9+/=\s]+$/.test(text)) tries.push(Buffer.from(text, "base64"));
  return tries.flatMap((t) => { try { return [new X509Certificate(t)]; } catch { return []; } });
}
const field = (dn, k) => (dn ?? "").split("\n").find((l) => l.startsWith(k + "="))?.slice(k.length + 1) ?? "";
const failed = [];
const seen = new Set();
function save(name, url) {
  if (seen.has(url)) return;
  seen.add(url);
  try {
    const buf = curl(url);
    if (!parse(buf).length) { failed.push([name, url, "the reply is not a certificate"]); return; }
    writeFileSync(join(DIR, name + ".cer"), buf);
  } catch { failed.push([name, url, "download failed"]); }
}

console.log("Downloading...");
for (const [name, url] of FILES) save(name, url);
for (const [name, page] of PAGES) {
  try {
    const html = curl(page).toString("utf8");
    const links = [...html.matchAll(/(?:href|src)\s*=\s*["']?([^"'\s>]+\.(?:cer|crt|pem|der))/gi)].map((m) => new URL(m[1].replaceAll("&amp;", "&"), page).href);
    if (!links.length) failed.push([name, page, "no certificate links in the page, open it by hand"]);
    for (const url of new Set(links)) {
      const base = decodeURIComponent(url.split("/").pop()).replace(/\.\w+$/, "").replace(/[^\w-]+/g, "_");
      save(`${name}-${base}`, url);
    }
  } catch { failed.push([name, page, "page did not open, open it by hand"]); }
}

function load() {
  const byPrint = new Map();
  for (const f of readdirSync(DIR)) {
    if (!/\.(cer|crt|pem|der)$/i.test(f)) continue;
    for (const c of parse(readFileSync(join(DIR, f)))) if (!byPrint.has(c.fingerprint256)) byPrint.set(c.fingerprint256, { c, f });
  }
  return [...byPrint.values()];
}
let all = load();
// follow the "issuer certificate" address for anything whose issuer is missing
for (let round = 0; round < 3; round++) {
  const before = seen.size;
  for (const { c, f } of all) {
    if (c.subject === c.issuer || all.some((x) => c.checkIssued(x.c))) continue;
    const url = c.infoAccess?.match(/CA Issuers - URI:(\S+)/)?.[1];
    if (url && /^https?:\/\//.test(url)) save("issuer-of-" + f.replace(/\.\w+$/, ""), url);
  }
  if (seen.size === before) break;
  all = load();
}

const issued = (child, parent) => { try { return parent.ca && child.checkIssued(parent) && child.verify(parent.publicKey); } catch { return false; } };
const roots = all.filter(({ c }) => c.subject === c.issuer && /^CCA India/i.test(field(c.subject, "CN")) && issued(c, c));
function chain(c, depth = 0) {
  if (roots.some((r) => r.c.fingerprint256 === c.fingerprint256)) return [field(c.subject, "CN")];
  if (depth > 5) return null;
  for (const p of all) if (p.c !== c && issued(c, p.c)) { const up = chain(p.c, depth + 1); if (up) return [field(c.subject, "CN"), ...up]; }
  return null;
}
const good = [];
console.log(`\nCertificates in ${DIR}\n`);
for (const { c, f } of all.sort((a, b) => field(a.c.subject, "CN").localeCompare(field(b.c.subject, "CN")))) {
  const path = chain(c);
  const cn = field(c.subject, "CN");
  const state = !path ? "NOT TRUSTED " : !c.ca ? "NOT A CA    " : "OK          ";
  if (path && c.ca) good.push(cn);
  console.log(`${state}${cn}   [${f}]${path ? "" : "   issuer: " + field(c.issuer, "CN")}`);
}
console.log("\nRoots (Claude Code must compare these with the pinned roots in the repo)");
for (const { c } of roots) console.log(`  ${field(c.subject, "CN")}  SHA-256 ${c.fingerprint256}`);
if (!roots.length) console.log("  NONE. Nothing can be trusted until the CCA India root downloads.");

console.log("\nCoverage");
for (const [label, re, sub] of WANTED) {
  const mine = good.filter((n) => re.test(n));
  const subOk = sub ? mine.some((n) => sub.test(n)) : null;
  console.log(`  ${label.padEnd(12)} CA ${mine.length ? "yes" : "NO "}   signing sub-CA ${subOk === null ? "not needed (eSign only)" : subOk ? "yes" : "MISSING"}`);
}
if (failed.length) {
  console.log("\nCould not get these. Open the address in your browser and save the file into " + DIR);
  for (const [n, u, why] of failed) console.log(`  ${n}: ${why}\n    ${u}`);
}
