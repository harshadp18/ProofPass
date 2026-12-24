/** TA-19: the package writes nothing to the console, the disk or the network. */
import fs from 'node:fs';
import net from 'node:net';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadAadhaarAnchors, loadPdfRoots, verifyAadhaarQr, verifyDocumentPdf } from '../src/index';
import texts from './fixtures/aadhaar.json';

const CERTS = resolve(import.meta.dirname, '../certs');
const read = (path: string) => fs.readFileSync(resolve(CERTS, path));
const anchors = loadAadhaarAnchors(read, { trustTestKey: true });
const roots = loadPdfRoots(read, { trustDemoCa: true });
const DEMO = resolve(import.meta.dirname, '../../../apps/platform/public/demo');
const PDFS = ['good', 'tampered', 'appended', 'unsigned', 'personal-cert', 'lookalike'].map(
  (name) =>
    [name, new Uint8Array(fs.readFileSync(resolve(DEMO, `marksheet-${name}.pdf`)))] as const,
);
const LOCKER = ['degree', 'income', 'licence', 'marksheet-10'].map(
  (name) => [name, new Uint8Array(fs.readFileSync(resolve(DEMO, `locker-${name}.pdf`)))] as const,
);
const AT = new Date('2026-12-22T12:00:00Z');

const spies: { mock: { calls: unknown[] } }[] = [];
beforeEach(() => {
  for (const method of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const)
    spies.push(vi.spyOn(console, method).mockImplementation(() => undefined));
  spies.push(vi.spyOn(process.stdout, 'write').mockReturnValue(true));
  spies.push(vi.spyOn(process.stderr, 'write').mockReturnValue(true));
  for (const method of ['writeFileSync', 'appendFileSync', 'openSync', 'writeFile'] as const)
    spies.push(vi.spyOn(fs, method));
  for (const method of ['writeFile', 'appendFile', 'open'] as const)
    spies.push(vi.spyOn(fs.promises, method));
  spies.push(vi.spyOn(net.Socket.prototype, 'connect'));
  spies.push(vi.spyOn(globalThis, 'fetch'));
});
afterEach(() => {
  spies.length = 0;
  vi.restoreAllMocks();
});
const writes = () => spies.reduce((n, spy) => n + spy.mock.calls.length, 0);

it('TA-19 the spies see a write', () => {
  console.log('x');
  expect(writes()).toBeGreaterThan(0);
});
it.each([...Object.entries(texts), ['not a code', '123'], ['no digits', 'abc']])(
  'TA-19 Aadhaar: %s',
  (_name, text) => {
    verifyAadhaarQr(text, anchors, AT);
    expect(writes()).toBe(0);
  },
);
it.each([...PDFS, ...LOCKER, ['no PDF', new Uint8Array(2000)] as const])(
  'TA-19 marksheet: %s',
  async (_name, pdf) => {
    await verifyDocumentPdf(pdf, roots, AT);
    expect(writes()).toBe(0);
  },
);
