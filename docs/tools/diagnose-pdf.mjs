// ProofPass: why does this PDF fail? Offline, no dependencies, needs Node 20 or later.
//   node diagnose-pdf.mjs "C:\path\marksheet.pdf"
// Prints signature and certificate facts only. It never prints the text of the document,
// the file name, or the name on a private person's certificate.
import fs from 'node:fs';
import crypto from 'node:crypto';

const path = process.argv[2];
if (!path) { console.error('Usage: node diagnose-pdf.mjs "C:\\path\\file.pdf"'); process.exit(1); }
const file = fs.readFileSync(path);
const s = file.toString('latin1');
const out = (k, v) => console.log(String(k).padEnd(26) + v);
const hash = (alg, buf) => crypto.createHash(alg).update(buf).digest();
const field = (dn, k) => (dn || '').split('\n').filter((l) => l.startsWith(k + '=')).map((l) => l.slice(k.length + 1)).join(' / ');
const clean = (t) => String(t).replace(/[^\x20-\x7e]/g, '?').slice(0, 160);

out('size (bytes)', file.length);
if (!s.slice(0, 1024).includes('%PDF-')) {
  const h = file.subarray(0, 4).toString('hex');
  out('RESULT', h.startsWith('ffd8') ? 'JPEG picture, not a PDF' : h === '89504e47' ? 'PNG picture, not a PDF' : 'Not a PDF');
  process.exit(0);
}
out('encrypted', /\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(s) ? 'YES (password-protected)' : 'no');
const producer = s.match(/\/Producer\s*\(([^)]{0,80})\)/);
out('producer', producer ? clean(producer[1]) : 'not readable');

const ranges = [...s.matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g)];
out('signatures', ranges.length);
if (!ranges.length) {
  out('RESULT', 'NO SIGNATURE. It was re-saved, printed to PDF, or came from Uploaded Documents.');
  process.exit(0);
}

// PDF literal string, with escapes, starting at "("
function literal(str, i) {
  const bytes = []; let depth = 0;
  for (; i < str.length; i++) {
    let c = str[i];
    if (c === '\\') {
      const n = str[++i];
      const o = str.slice(i, i + 3).match(/^[0-7]{1,3}/);
      if (o) { bytes.push(parseInt(o[0], 8) & 255); i += o[0].length - 1; continue; }
      if (n === '\r') { if (str[i + 1] === '\n') i++; continue; }
      if (n === '\n') continue;
      bytes.push(({ n: 10, r: 13, t: 9, b: 8, f: 12 })[n] ?? n.charCodeAt(0)); continue;
    }
    if (c === '(') { if (depth++ === 0) continue; }
    if (c === ')') { if (--depth === 0) return Buffer.from(bytes); }
    bytes.push(c.charCodeAt(0));
  }
  return Buffer.from(bytes);
}
// every parseable certificate inside a block of bytes
function certsIn(buf) {
  const found = [];
  for (let i = 0; i + 4 < buf.length; i++) {
    if (buf[i] !== 0x30 || buf[i + 1] !== 0x82) continue;
    const len = buf.readUInt16BE(i + 2) + 4;
    if (len < 300 || i + len > buf.length) continue;
    try { const x = new crypto.X509Certificate(buf.subarray(i, i + len)); if (x.raw.length === len) { found.push(x); i += len - 1; } } catch { /* not a certificate */ }
  }
  return found;
}

ranges.forEach((m, n) => {
  const [a, b, c, d] = m.slice(1).map(Number);
  console.log(`\n--- signature ${n + 1} of ${ranges.length} ---`);
  // the signature dictionary around this /ByteRange, without the /Contents value
  const from = s.lastIndexOf(' obj', Math.min(m.index, b));
  const to = s.indexOf('endobj', Math.max(m.index, c));
  const dict = s.slice(from, b) + ' ' + s.slice(c, to < 0 ? c + 20000 : to);
  const sub = (dict.match(/\/SubFilter\s*\/([\w.]+)/) || [])[1] || 'not found';
  out('format (SubFilter)', sub);
  const rest = s.slice(c + d);
  out('covers whole file', a === 0 && /^\s*$/.test(rest) ? 'yes' : `NO, ${rest.length} bytes after it`);

  const gap = s.slice(b, c).trim();
  if (!/^<[0-9A-Fa-f\s]*>$/.test(gap)) { out('contents', 'UNEXPECTED SHAPE'); return; }
  const contents = Buffer.from(gap.slice(1, -1).replace(/\s/g, ''), 'hex');
  const signed = Buffer.concat([file.subarray(a, a + b), file.subarray(c, c + d)]);

  const pool = certsIn(contents);
  let ci = dict.search(/\/Cert\s*[[(<]/);
  if (ci >= 0) {
    ci += 5; while (/\s/.test(dict[ci])) ci++;
    const list = dict[ci] === '['; let i = list ? ci + 1 : ci;
    do {
      while (/\s/.test(dict[i])) i++;
      if (dict[i] === '<') { const e = dict.indexOf('>', i); pool.push(...certsIn(Buffer.from(dict.slice(i + 1, e).replace(/\s/g, ''), 'hex'))); i = e + 1; }
      else if (dict[i] === '(') { pool.push(...certsIn(literal(dict, i))); let dep = 0; for (; i < dict.length; i++) { if (dict[i] === '\\') { i++; continue; } if (dict[i] === '(') dep++; if (dict[i] === ')' && --dep === 0) { i++; break; } } }
      else break;
    } while (list);
  }
  const certs = pool.filter((x, i) => pool.findIndex((y) => y.fingerprint256 === x.fingerprint256) === i);
  out('certificates inside', certs.length);
  if (!certs.length) { out('RESULT', 'No certificate found inside the signature'); return; }

  // integrity
  let integrity = 'not checked (unknown format)';
  const leaf = certs.find((x) => !x.ca) || certs[0];
  if (sub === 'adbe.x509.rsa_sha1') {
    let off = contents[0] === 4 ? (contents[1] & 0x80 ? 2 + (contents[1] & 0x7f) : 2) : 0;
    const size = (leaf.publicKey.asymmetricKeyDetails?.modulusLength || 2048) / 8;
    let ok = false; try { ok = crypto.verify('RSA-SHA1', signed, leaf.publicKey, contents.subarray(off, off + size)); } catch { /* wrong key type */ }
    integrity = ok ? 'INTACT (RSA over SHA-1)' : 'BROKEN or wrong certificate';
  } else {
    const want = sub === 'adbe.pkcs7.sha1' ? [['sha1', 'sha1']] : [['sha256', 'sha256'], ['sha384', 'sha384'], ['sha512', 'sha512'], ['sha1', 'sha1']];
    const hit = want.find(([alg]) => contents.includes(hash(alg, signed)));
    integrity = hit ? `file digest matches (${hit[1]})` : 'DIGEST NOT FOUND, file probably changed after signing';
  }
  out('integrity', integrity);

  const hex = leaf.raw.toString('hex');
  const isDS = hex.includes('0606608264640a01');
  const org = field(leaf.subject, 'O');
  const personal = !org || /^personal$/i.test(org);
  out('signer organisation (O)', personal ? 'PRIVATE PERSON or missing' : clean(org));
  out('document-signer OID', isDS ? 'yes' : 'no');
  if (isDS) out('signer name (CN)', clean(field(leaf.subject, 'CN')));
  out('signer valid', `${leaf.validFrom}  to  ${leaf.validTo}`);
  const M = dict.match(/\/M\s*\(D:(\d{8})/);
  out('signing date (/M)', M ? M[1] : 'not in dictionary');

  let cur = leaf; const seen = new Set();
  while (cur && !seen.has(cur.fingerprint256)) {
    seen.add(cur.fingerprint256);
    out('issued by', clean(field(cur.issuer, 'CN') || field(cur.issuer, 'O')));
    if (cur.subject === cur.issuer) { out('chain in file', 'ends at a self-signed root'); break; }
    const next = certs.find((p) => p !== cur && cur.checkIssued(p) && cur.verify(p.publicKey));
    if (!next) {
      out('MISSING CERTIFICATE', clean(field(cur.issuer, 'CN')));
      const url = (cur.infoAccess || '').match(/CA Issuers - URI:([^\n]+)/);
      out('download it from', url ? clean(url[1]) : 'no address in the certificate');
      break;
    }
    cur = next;
  }
});
