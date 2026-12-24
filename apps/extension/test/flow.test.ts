/** Rules of the worker: TX-01, TX-03 to TX-07, TX-09 to TX-14 (SPEC §12, §9.29.4). */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  b64uEncode,
  generateP256,
  importEs256,
  receiptJwks,
  signReceipt,
  utf8Encode,
  type JWK,
  type ReceiptInput,
} from '@proofpass/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { createFlow, type FlowDeps } from '../src/background/flow';
import { FAILED, NOT_GENUINE } from '../src/background/receipt';
import { isStrict, setStrict } from '../src/shared/settings';

const PLATFORM = 'https://platform.example';
const SITE = 'https://unsobered.com';
const [SITE_TAB, WALLET_TAB, WINDOW] = [7, 8, 3];
const ID = 'A'.repeat(22);
const KEY = 'extension-id';
const { privateJwk } = await generateP256();
const receiptKey: JWK = (await receiptJwks(privateJwk)).keys[0]!;

/** What the browser and the platform saw. */
let log: { requests: { url: string; body: Record<string, string> }[]; sent: unknown[] };
let created: chrome.tabs.CreateProperties[];
let closed: number[];
let stored: Map<string, unknown>;
let siteUrl: string;
let clock: number;
let strict: () => Promise<boolean>;
/** Answer of `/result`; a test replaces it. */
let result: (body: Record<string, string>) => Promise<Response>;
let flow: ReturnType<typeof createFlow>;
let deps: FlowDeps;

const nonceHash = () => log.requests[0]!.body.nonceHash!;
const state = () => log.requests[0]!.body.state!;
const receiptInput = (change: Partial<ReceiptInput> = {}): ReceiptInput => ({
  iss: PLATFORM,
  aud: SITE,
  jti: ID,
  channel: 'EXTENSION',
  policy: { id: 'age-over-21', version: 2, policyHash: 'a'.repeat(64) },
  outcome: 'VERIFIED',
  code: 'OK',
  disclosedClaims: { ageOver21: true },
  assurance: 'ISSUED_BY_INSTITUTION',
  evidence: null,
  nonceHash: nonceHash(),
  ...change,
});
const seconds = () => Math.floor(clock / 1000);
const completed = async (change?: Partial<ReceiptInput>, now = seconds(), signer = privateJwk) =>
  Response.json({
    state: 'COMPLETED',
    receipt: await signReceipt(receiptInput(change), { privateJwk: signer, now }),
  });

beforeEach(() => {
  log = { requests: [], sent: [] };
  created = [];
  closed = [];
  stored = new Map();
  siteUrl = `${SITE}/some/page`;
  clock = Date.UTC(2026, 11, 23);
  result = () => completed();
  strict = async () => false;
  deps = {
    runtimeId: KEY,
    platformOrigin: PLATFORM,
    receiptKey,
    now: () => clock,
    strict: () => strict(),
    setTitle: () => undefined,
    fetch: (async (url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as Record<string, string>;
      log.requests.push({ url, body });
      if (url.endsWith('/result')) return result(body);
      const expiresAt = new Date(clock + 300_000).toISOString();
      return Response.json(
        { requestId: ID, walletUrl: `https://evil.example/wallet/r/${ID}`, expiresAt },
        { status: 201 },
      );
    }) as typeof fetch,
    storage: {
      get: async (key: string | null) =>
        key === null ? Object.fromEntries(stored) : { [key]: stored.get(key) },
      set: async (items: object) => {
        for (const [k, v] of Object.entries(items)) stored.set(k, v);
      },
      remove: async (key: string) => void stored.delete(key),
    } as unknown as FlowDeps['storage'],
    tabs: {
      create: async (properties: chrome.tabs.CreateProperties) => {
        created.push(properties);
        return { id: WALLET_TAB };
      },
      get: async () => ({ id: SITE_TAB, url: siteUrl }),
      update: async () => ({}),
      remove: async (id: number) => void closed.push(id),
      sendMessage: async (_: number, message: unknown) => void log.sent.push(message),
    } as unknown as FlowDeps['tabs'],
  };
  flow = createFlow(deps);
});

const sender = (change: Partial<chrome.runtime.MessageSender> = {}) =>
  ({
    id: KEY,
    frameId: 0,
    url: siteUrl,
    tab: { id: SITE_TAB, windowId: WINDOW, index: 4 },
    ...change,
  }) as chrome.runtime.MessageSender;
const start = (from = sender()) => flow.onMessage({ t: 'PP_START', adapterId: 'unsobered' }, from);
const endUrl = (change: Record<string, string> = {}) =>
  `${PLATFORM}/wallet/ext-done?${new URLSearchParams({ rid: ID, state: state(), ...change })}`;
const finish = () => flow.onWalletUrl(WALLET_TAB, endUrl());
const pending = () => stored.has(`flow:${WALLET_TAB}`);
const cleared = () => log.sent.filter((m) => (m as { t: string }).t === 'PP_CLEAR').length;

describe('start', () => {
  it('TX-01: a START from another origin, a sub-frame or another extension is ignored', async () => {
    await start(sender({ url: 'https://evil.example/' }));
    await start(sender({ url: 'https://unsobered.com.evil.example/' }));
    await start(sender({ url: 'http://unsobered.com/' }));
    await start(sender({ frameId: 2 }));
    await start(sender({ id: 'another-extension' }));
    await start(sender({ tab: undefined }));
    await flow.onMessage({ t: 'PP_START', adapterId: 'sula' }, sender());
    await flow.onMessage({ t: 'PP_START', adapterId: 'unsobered', siteOrigin: 'x' }, sender());
    expect(log.requests).toEqual([]);
    expect(created).toEqual([]);
  });

  it('TX-11: the wallet opens as a tab in the window of the site, at our own address', async () => {
    await start();
    expect(created).toEqual([
      {
        url: `${PLATFORM}/wallet/r/${ID}`,
        windowId: WINDOW,
        index: 5,
        openerTabId: SITE_TAB,
        active: true,
      },
    ]);
    expect(log.requests[0]!.body).toMatchObject({ adapterId: 'unsobered', siteOrigin: SITE });
    const src = new URL('../src/', import.meta.url);
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) =>
      f.endsWith('.ts'),
    );
    expect(files.length).toBeGreaterThan(5);
    for (const file of files)
      expect(readFileSync(new URL(file.replaceAll('\\', '/'), src), 'utf8')).not.toMatch(
        /windows\s*\.\s*create|window\s*\.\s*open/,
      );
  });

  it('the nonce is sent only when the result is fetched', async () => {
    await start();
    const { nonce } = stored.get(`flow:${WALLET_TAB}`) as { nonce: string };
    expect(JSON.stringify([log.requests, created])).not.toContain(nonce);
    await finish();
    expect(log.requests[1]).toEqual({
      url: `${PLATFORM}/api/v1/ext/requests/${ID}/result`,
      body: { nonce },
    });
  });
});

describe('finish', () => {
  it('TX-03: a wrong state, id, path, origin or tab does nothing and keeps the flow', async () => {
    await start();
    const wrong: [number, string][] = [
      [WALLET_TAB, endUrl({ state: 'B'.repeat(43) })],
      [WALLET_TAB, endUrl({ rid: 'B'.repeat(22) })],
      [WALLET_TAB, endUrl().replace('/wallet/ext-done', '/wallet/ext-done/x')],
      [WALLET_TAB, endUrl().replace(PLATFORM, 'https://evil.example')],
      [WALLET_TAB, endUrl().replace(PLATFORM, `${PLATFORM}.evil.example`)],
      [WALLET_TAB, `${PLATFORM}/wallet/ext-done`],
      [WALLET_TAB + 1, endUrl()],
    ];
    for (const [tab, url] of wrong) await flow.onWalletUrl(tab, url);
    expect(log.requests).toHaveLength(1);
    expect(log.sent).toEqual([]);
    expect(pending()).toBe(true);

    // The right address, also when the browser reports it twice, clears once.
    await Promise.all([finish(), finish()]);
    expect(log.sent).toEqual([{ t: 'PP_CLEAR' }]);
    expect(pending()).toBe(false);
    expect(closed).toEqual([WALLET_TAB]);
  });

  it('TX-05: a receipt that is not exactly ours is refused', async () => {
    const other = (await generateP256()).privateJwk;
    /** Signed with the real key, but with another header. */
    const withHeader = async (header: object) => {
      const { receipt } = (await (await completed()).json()) as { receipt: string };
      const head = b64uEncode(utf8Encode(JSON.stringify({ kid: receiptKey.kid, ...header })));
      const input = `${head}.${receipt.split('.')[1]}`;
      const signature = await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        (await importEs256(privateJwk)) as CryptoKey,
        utf8Encode(input) as BufferSource,
      );
      const jwt = `${input}.${b64uEncode(new Uint8Array(signature))}`;
      return Response.json({ state: 'COMPLETED', receipt: jwt });
    };
    const bad: [string, () => Promise<Response>][] = [
      ['signature', () => completed({}, seconds(), other)],
      ['aud', () => completed({ aud: 'https://sulavineyards.com' })],
      ['iss', () => completed({ iss: 'https://evil.example' })],
      ['jti', () => completed({ jti: 'B'.repeat(22) })],
      ['nonceHash', () => completed({ nonceHash: 'b'.repeat(64) })],
      ['no nonceHash', () => completed({ nonceHash: null })],
      ['exp', () => completed({}, seconds() - 121)],
      ['typ', () => withHeader({ alg: 'ES256', typ: 'jwt' })],
      ['alg', () => withHeader({ alg: 'none', typ: 'pp-receipt+jwt' })],
      ['missing', async () => Response.json({ state: 'COMPLETED', receipt: null })],
    ];
    for (const [name, answer] of bad) {
      log = { requests: [], sent: [] };
      result = answer;
      await start();
      await finish();
      expect([name, log.sent]).toEqual([name, [{ t: 'PP_DENIED', text: FAILED }]]);
    }
    // The helper itself makes a valid receipt, so the header tests test the header.
    log = { requests: [], sent: [] };
    result = () => withHeader({ alg: 'ES256', typ: 'pp-receipt+jwt' });
    await start();
    await finish();
    expect(cleared()).toBe(1);
  });

  it('TX-06: everything except VERIFIED with the claim true is denied', async () => {
    const none = { disclosedClaims: {} };
    const cases: [() => Promise<Response>, string][] = [
      [
        () => completed({ disclosedClaims: { ageOver21: false } }),
        'Your credential says Over 21: No. The gate was left closed.',
      ],
      [() => completed({ disclosedClaims: { ageOver18: true } }), FAILED],
      [() => completed(none), FAILED],
      [
        () => completed({ outcome: 'INCOMPLETE', code: 'HOLDER_DECLINED', ...none }),
        'You declined. Nothing was shared.',
      ],
      [
        () => completed({ outcome: 'REJECTED', code: 'CREDENTIAL_REVOKED', ...none }),
        'The issuer has revoked this credential.',
      ],
      [async () => new Response(null, { status: 429 }), FAILED],
      [async () => new Response('not json'), FAILED],
      [() => Promise.reject(new TypeError('Failed to fetch')), FAILED],
      [async () => Response.json({ state: 'EXPIRED', receipt: null }), FAILED],
    ];
    for (const [answer, text] of cases) {
      log = { requests: [], sent: [] };
      result = answer;
      await start();
      await finish();
      expect(log.sent).toEqual([{ t: 'PP_DENIED', text }]);
    }
    expect(stored.has(`cleared:${SITE_TAB}`)).toBe(false);
  });

  it('TX-13: strict mode clears only for a genuine document', async () => {
    const document = { assurance: 'DOCUMENT_ATTESTED' } as const;
    const cases: [Partial<ReceiptInput>, object][] = [
      [{ ...document, evidence: 'OFFICIAL' }, { t: 'PP_CLEAR' }],
      [
        { ...document, evidence: 'TEST' },
        { t: 'PP_DENIED', text: NOT_GENUINE },
      ],
      // The demo college is an institution, not a document.
      [{ evidence: null }, { t: 'PP_DENIED', text: NOT_GENUINE }],
    ];
    strict = async () => true;
    for (const [change, message] of cases) {
      log = { requests: [], sent: [] };
      result = () => completed(change);
      await start();
      await finish();
      expect(log.sent).toEqual([message]);
    }
    // A setting that cannot be read opens nothing.
    log = { requests: [], sent: [] };
    strict = () => Promise.reject(new Error('storage'));
    result = () => completed({ ...document, evidence: 'OFFICIAL' });
    await start();
    await finish();
    expect(log.sent).toEqual([{ t: 'PP_DENIED', text: FAILED }]);
  });

  it('TX-13: demo mode is the default, and a damaged setting counts as strict', async () => {
    const values: Record<string, unknown> = {};
    const storage = {
      get: async () => ({ ...values }),
      set: async (items: object) => void Object.assign(values, items),
    } as unknown as chrome.storage.StorageArea;
    expect(await isStrict(storage)).toBe(false);
    await setStrict(storage, true);
    expect(await isStrict(storage)).toBe(true);
    await setStrict(storage, false);
    expect(await isStrict(storage)).toBe(false);
    values.acceptTestEvidence = 'x';
    expect(await isStrict(storage)).toBe(true);
  });

  it('TX-04: a second visit of the end page sends nothing more', async () => {
    await start();
    const url = endUrl();
    await flow.onWalletUrl(WALLET_TAB, url);
    await flow.onWalletUrl(WALLET_TAB, url);
    expect(log.sent).toEqual([{ t: 'PP_CLEAR' }]);
    // One request to create, one for the result.
    expect(log.requests).toHaveLength(2);
  });

  it('TX-07: a site tab that is closed or shows another site gets no message', async () => {
    await start();
    siteUrl = 'https://evil.example/';
    await finish();
    expect(log.sent).toEqual([]);

    siteUrl = `${SITE}/some/page`;
    log = { requests: [], sent: [] };
    await start();
    deps.tabs.get = () => Promise.reject(new Error('No tab with id'));
    await finish();
    expect(log.sent).toEqual([]);
    // Nothing is remembered as cleared, and no flow is left.
    expect([...stored.keys()]).toEqual([]);
  });

  it('TX-09: closing the wallet tab cancels, and so does a late answer', async () => {
    await start();
    const url = endUrl();
    await flow.onTabRemoved(WALLET_TAB);
    expect(log.sent).toEqual([{ t: 'PP_DENIED', text: 'Verification cancelled' }]);
    expect(pending()).toBe(false);
    await flow.onWalletUrl(WALLET_TAB, url);
    expect(cleared()).toBe(0);

    log = { requests: [], sent: [] };
    await start();
    clock += 5 * 60_000 + 1;
    await finish();
    expect(log.sent).toEqual([{ t: 'PP_DENIED', text: 'Verification cancelled' }]);
  });

  it('TX-12: a worker that was stopped in between finishes the flow', async () => {
    await start();
    // Chrome starts the worker again: a new module, the same `storage.session`.
    flow = createFlow(deps);
    await finish();
    expect(log.sent).toEqual([{ t: 'PP_CLEAR' }]);
    expect(pending()).toBe(false);
    flow = createFlow(deps);
    expect(await flow.onMessage({ t: 'PP_HELLO' }, sender())).toEqual({ cleared: true });
  });
});

describe('TX-10 the built files', () => {
  const dist = new URL('../dist-test/', import.meta.url);
  const read = (name: string) => readFileSync(new URL(name, dist), 'utf8');

  it('ask for nothing extra and hold no secret', () => {
    const manifest = JSON.parse(read('manifest.json')) as Record<string, unknown>;
    expect(manifest.permissions).toEqual(['storage']);
    const [platform, ...sites] = manifest.host_permissions as string[];
    expect(platform).toMatch(/^(https:\/\/[^/*]+|http:\/\/localhost:\d+)\/\*$/);
    expect(sites).toEqual([`${SITE}/*`]);
    expect(manifest.content_scripts).toEqual([
      { matches: sites, js: ['content.js'], run_at: 'document_idle', all_frames: false },
    ]);
    for (const key of [
      'externally_connectable',
      'optional_permissions',
      'web_accessible_resources',
    ])
      expect(manifest).not.toHaveProperty(key);
    for (const file of ['background.js', 'content.js', 'popup.js', 'popup.html'])
      expect(read(file)).not.toMatch(/pp_sk_|PRIVATE|"d":"|windows\.create|window\.open/);
  });
});

describe('TX-14 the committed bundle for the deployed platform', () => {
  const live = new URL('../dist-live/', import.meta.url);
  /** Git may have changed the line ends of the source files. */
  const text = (dir: URL, name: string) =>
    readFileSync(new URL(name, dir), 'latin1').replaceAll('\r\n', '\n');
  const files = readdirSync(live).sort();

  it('holds only the files of the extension, for the live address', () => {
    expect(files).toEqual([
      'background.js',
      'content.js',
      'icon-128.png',
      'manifest.json',
      'popup.html',
      'popup.js',
    ]);
    const manifest = JSON.parse(text(live, 'manifest.json')) as Record<string, unknown>;
    expect(manifest.permissions).toEqual(['storage']);
    expect(manifest.host_permissions).toEqual([
      'https://proofpass-platform.vercel.app/*',
      `${SITE}/*`,
    ]);
    for (const name of files.filter((f) => !f.endsWith('.png')))
      expect(text(live, name)).not.toMatch(
        /localhost|127\.0\.0\.1|[A-Z]:[\\/]+Users|\/(?:Users|home)\/|sourceMappingURL|pp_sk_|PRIVATE|"?\bd"?:"[\w-]{43}"|windows\.create|window\.open/,
      );
  });

  it('equals a new build of this source', () => {
    const key = /\{kty:"EC",crv:"P-256",x:"([\w-]{43})",y:"([\w-]{43})"/.exec(
      text(live, 'background.js'),
    )!;
    const build = fileURLToPath(new URL('../build.mjs', import.meta.url));
    execFileSync(process.execPath, [build, 'dist-test/live'], {
      env: {
        ...process.env,
        EXT_PLATFORM_ORIGIN: 'https://proofpass-platform.vercel.app',
        EXT_RECEIPT_PUBLIC_JWK: JSON.stringify({ kty: 'EC', crv: 'P-256', x: key[1], y: key[2] }),
      },
    });
    const fresh = new URL('../dist-test/live/', import.meta.url);
    // On a failure build `dist-live` again with the values of the deployment (README).
    for (const name of files) expect(text(live, name) === text(fresh, name), name).toBe(true);
  });
});
