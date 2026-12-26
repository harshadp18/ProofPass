/** Drives the wallet store itself, for what has no screen yet (DV-80, phase 2). */
import { devices, expect, type Browser, type Page } from "@playwright/test";
import type { WalletTestHooks } from "../../src/lib/wallet/test-hooks";
import { PLATFORM } from "./env";
import { PASSPHRASE } from "./helpers";

type Hooked = { proofpassTest: WalletTestHooks };

/** A device: its own storage and cookies. A phone also has the size, touch and name of an iPhone. */
export async function device(browser: Browser, kind: "mac" | "phone" = "mac"): Promise<Page> {
  const context = await browser.newContext({ ...(kind === "phone" && devices["iPhone 15"]), baseURL: PLATFORM });
  const page = await context.newPage();
  await openWalletPage(page);
  return page;
}
/** The hooks load with this page, and stay when it moves on to setup or unlock. */
export async function openWalletPage(page: Page): Promise<void> {
  await page.goto(`/wallet/r/${"A".repeat(22)}`);
  await page.waitForFunction(() => {
    const hooks = (window as unknown as Partial<Hooked>).proofpassTest;
    return hooks && hooks.wallet.getState().status !== "LOADING";
  });
}
export const uniqueName = (): string => `u${crypto.randomUUID().slice(0, 12)}`;

export const create = (page: Page, name: string, passphrase = PASSPHRASE, mailboxes?: Record<string, string>) =>
  page.evaluate(
    ([n, p, m]) =>
      (window as unknown as Hooked).proofpassTest.wallet
        .getState()
        .create(p, n, m)
        .then(
          () => "ok",
          (e: { code?: string }) => e.code ?? "error",
        ),
    [name, passphrase, mailboxes] as const,
  );
/** `ok`, or the message for the person. */
export const unlockAs = (page: Page, name: string, passphrase = PASSPHRASE) =>
  page.evaluate(async ([n, p]) => {
    const result = await (window as unknown as Hooked).proofpassTest.wallet.getState().unlock(p, n);
    return result.ok ? "ok" : result.error;
  }, [name, passphrase] as const);
export const act = (page: Page, action: "lock" | "signOut" | "reset" | "clearReceipts") =>
  page.evaluate(async (a) => {
    await (window as unknown as Hooked).proofpassTest.wallet.getState()[a]();
  }, action);

/** A credential with a key of its own. It is not signed: these tests never present it. */
export const addCredential = (page: Page, id: string = crypto.randomUUID()) =>
  page.evaluate(async (credentialId) => {
    const { privateKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
    const part = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, "");
    const jwt = [part({ kid: "test" }), part({ iat: 1_700_000_000, status: { status_list: { idx: 1 } } }), "test"].join(".");
    const { x, y, d } = await crypto.subtle.exportKey("jwk", privateKey);
    await (window as unknown as Hooked).proofpassTest.wallet.getState().addCredential({
      id: credentialId,
      iss: "https://college.example",
      issuerName: "Test College",
      vct: "urn:proofpass:vct:student-enrolment:v1",
      sdJwt: `${jwt}~`,
      holderPrivateJwk: { kty: "EC", crv: "P-256", x: x!, y: y!, d: d! },
      claims: { institutionName: "Zebra Test College" },
      expiresAt: "2030-01-01T00:00:00.000Z",
      addedAt: new Date().toISOString(),
      source: "DIGITAL_OFFER",
    });
    return credentialId;
  }, id);
export const removeCredential = (page: Page, id: string) =>
  page.evaluate((i) => (window as unknown as Hooked).proofpassTest.wallet.getState().removeCredential(i), id);
export const finishRequest = (page: Page, requestId: string, code = "OK") =>
  page.evaluate(
    ([r, c]) =>
      (window as unknown as Hooked).proofpassTest.wallet.getState().finishRequest({
        requestId: r,
        verifierName: "Shop",
        verifierDomain: "shop.example",
        purpose: "Test",
        disclosedClaimNames: [],
        outcome: "VERIFIED",
        code: c,
        credentialId: null,
      }),
    [requestId, code] as const,
  );
/** What the tab reports, without any key. */
export const look = (page: Page) =>
  page.evaluate(() => {
    const { wallet, sync, inbox } = (window as unknown as Hooked).proofpassTest;
    const s = wallet.getState();
    return {
      status: s.status,
      username: s.username,
      lockReason: s.lockReason,
      hasKey: s.key !== null,
      credentials: (s.vault?.credentials ?? []).map((c) => c.id).sort(),
      keys: (s.vault?.credentials ?? []).map((c) => c.holderPrivateJwk.d).sort(),
      receipts: s.receipts.map((r) => r.requestId).sort(),
      mailboxes: Object.keys(s.vault?.mailboxes ?? {}),
      inbox: inbox.getState().requests.length + inbox.getState().offers.length,
      sync: sync.getState().state,
    };
  });
export const expectSync = (page: Page, state: string) =>
  expect.poll(async () => (await look(page)).sync, { timeout: 20_000 }).toBe(state);
/** As when the network returns: reads the server now, not after 30 seconds. */
export const pullNow = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event("online")));

/** Everything that this browser stores for the site. */
export const dump = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("proofpass-wallet");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const stores: Record<string, { key: string; value: unknown }[]> = {};
    for (const name of [...db.objectStoreNames]) {
      const store = db.transaction(name).objectStore(name);
      const read = <T>(r: IDBRequest<T>) => new Promise<T>((done) => (r.onsuccess = () => done(r.result)));
      const [keys, values] = await Promise.all([read(store.getAllKeys()), read(store.getAll())]);
      stores[name] = keys.map((key, i) => ({ key: String(key), value: values[i] as unknown }));
    }
    const version = db.version;
    db.close();
    return { version, stores, session: JSON.stringify({ ...sessionStorage }), local: JSON.stringify({ ...localStorage }) };
  });
