/** TE-59: one wallet on two devices (DV-80). Only with `E2E_WALLET_SYNC=true`. */
import { createHmac, randomBytes } from "node:crypto";
import { expect, test, type Page, type Route } from "@playwright/test";
import postgres from "postgres";
import * as core from "../../src/lib/wallet/vault-core";
import { TEST_BRIDGE_DB, urlFor } from "../integration/test-env";
import { PLATFORM, platformEnv } from "./env";
import {
  addMarksheet,
  askFor,
  createInvite,
  createWallet,
  credential,
  holderName,
  logIn,
  openPage,
  PASSPHRASE,
  receiveCredential,
  revokeCredential,
  signInIssuer,
  signInVerifier,
  SYNC,
  unlock,
} from "./helpers";
import {
  act,
  addCredential,
  create,
  device,
  dump,
  expectSync,
  finishRequest,
  look,
  openWalletPage,
  pullNow,
  removeCredential,
  uniqueName,
  unlockAs,
} from "./wallet-hooks";

test.skip(!SYNC, "E2E_WALLET_SYNC is not set");

const VAULT = "**/api/v1/vault";
const NEW = `${PASSPHRASE} new`;
const wrongAccount = "Username or passphrase is wrong.";
const sql = postgres(urlFor("pp_platform"), { max: 1 });
test.afterAll(() => sql.end());
/** How many vaults the server has for each name. Other tests create vaults at the same time. */
const vaultsOf = (...names: string[]) =>
  Promise.all(
    names.map(async (name) => {
      const secret = Buffer.from(platformEnv().VAULT_INDEX_SECRET!, "base64");
      const hash = createHmac("sha256", secret).update(`user|${name.toLowerCase()}`).digest("hex");
      return Number((await sql`select count(*) from platform.holder_vaults where username_hash = ${hash}`)[0]!.count);
    }),
  );
const close = (...pages: Page[]) => Promise.all(pages.map((p) => p.context().close()));
const has = (page: Page, ids: string[]) =>
  expect.poll(async () => (await look(page)).credentials, { timeout: 20_000 }).toEqual([...ids].sort());

/** Cuts this device off from the vault API. The pages themselves keep loading, as `next dev` needs. */
const setOffline = (page: Page, offline: boolean) =>
  offline
    ? page.context().route("**/api/v1/vault{,/**}", (route) => route.abort())
    : page.context().unroute("**/api/v1/vault{,/**}");

/** The same account, open on two devices. */
async function twoDevices(browser: Parameters<typeof device>[0]) {
  const [mac, phone] = [await device(browser), await device(browser, "phone")];
  const name = uniqueName();
  expect(await create(mac, name)).toBe("ok");
  const first = await addCredential(mac);
  await expectSync(mac, "SYNCED");
  expect(await unlockAs(phone, name)).toBe("ok");
  await expectSync(phone, "SYNCED");
  return { mac, phone, name, first };
}
/** Another device changes the passphrase. It calls the API itself, so no wallet store takes part. */
async function changePassphrase(page: Page, name: string): Promise<void> {
  const post = async (path: string, data: object) => {
    const res = await page.request.post(`/api/v1/vault/${path}`, { data, headers: { origin: PLATFORM } });
    expect(res.ok()).toBe(true);
    return (await res.json()) as Record<string, never>;
  };
  const { salt } = await post("params", { username: name });
  const old = await core.deriveKeys(name, PASSPHRASE, salt!, 1);
  const vault = await post("login", { username: name, authKey: old.authKey });
  const { vaultId, wrapped, keyEpoch } = vault as unknown as { vaultId: string; wrapped: core.Box; keyEpoch: number };
  // The raw vault key is needed once, to wrap it again.
  const u = (s: string) => Buffer.from(s, "base64url");
  const aad = new TextEncoder().encode(`proofpass/key/v1|1|${vaultId}|${keyEpoch}`);
  const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: u(wrapped.iv), additionalData: aad }, old.wrapKey, u(wrapped.ct));
  const newSalt = randomBytes(16).toString("base64url");
  const next = await core.deriveKeys(name, NEW, newSalt, 1);
  const meta = { suite: 1, vaultId, keyEpoch: keyEpoch + 1 };
  await post("rekey", {
    currentAuthKey: old.authKey,
    suite: 1,
    salt: newSalt,
    authKey: next.authKey,
    keyEpoch: meta.keyEpoch,
    wrapped: await core.wrapVaultKey(new Uint8Array(raw), next.wrapKey, meta),
  });
}

test("TE-59 a second device gets the same wallet with the same keys, and later changes both ways", async ({ browser }) => {
  const { mac, phone, name, first } = await twoDevices(browser);
  expect((await look(phone)).credentials).toEqual([first]);
  expect((await look(phone)).keys).toEqual((await look(mac)).keys);

  await finishRequest(mac, "R".repeat(22));
  const second = await addCredential(phone);
  for (const page of [mac, phone]) await expectSync(page, "SYNCED");
  await pullNow(mac);
  await has(mac, [first, second]);
  await pullNow(phone);
  await expect.poll(async () => (await look(phone)).receipts).toEqual(["R".repeat(22)]);

  // Nothing readable is stored on the device or on the server.
  await act(phone, "signOut");
  const rows = await sql`select * from platform.holder_vaults v left join platform.holder_vault_history h using (vault_id)`;
  const stored = JSON.stringify([await dump(phone), rows]);
  for (const secret of [name, PASSPHRASE, "Zebra", "Shop", first]) expect(stored).not.toContain(secret);
  await close(mac, phone);
});

test("TE-59 two changes at the same moment are both kept", async ({ browser }) => {
  const { mac, phone, first } = await twoDevices(browser);
  const added = await Promise.all([mac, phone, mac, phone].map((page) => addCredential(page)));
  for (const page of [mac, phone]) await expectSync(page, "SYNCED");
  for (const page of [mac, phone]) await pullNow(page);
  for (const page of [mac, phone]) await has(page, [first, ...added]);
  await close(mac, phone);
});

test("TE-59 nothing is lost and nothing comes back after a time offline", async ({ browser }) => {
  const { mac, phone, first } = await twoDevices(browser);
  await setOffline(phone, true);
  const offline = await addCredential(phone);
  await expectSync(phone, "WAITING");
  await removeCredential(mac, first);
  await expectSync(mac, "SYNCED");
  // It still opens here without the network.
  await act(phone, "lock");
  expect(await unlockAs(phone, "")).toBe("ok");
  await has(phone, [first, offline]);
  await setOffline(phone, false);
  await pullNow(phone);
  await expectSync(phone, "SYNCED");
  await pullNow(mac);
  for (const page of [mac, phone]) await has(page, [offline]);
  await close(mac, phone);
});

test("TE-59 a change during an upload is uploaded too, and a lost answer repeats nothing", async ({ browser }) => {
  const { mac, phone, first } = await twoDevices(browser);
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  let writes = 0;
  const hold = async (route: Route) => {
    if (route.request().method() !== "PUT") return route.continue();
    writes++;
    if (writes === 1) await held;
    // The server has the second one, but its answer never arrives.
    if (writes === 2) {
      await route.fetch();
      return route.abort();
    }
    return route.continue();
  };
  await mac.context().route(VAULT, hold);
  const one = await addCredential(mac);
  await expect.poll(() => writes).toBe(1);
  const two = await addCredential(mac);
  release();
  // The third try finds its own second one on the server and merges with it.
  await expect.poll(() => writes).toBeGreaterThan(2);
  await expectSync(mac, "SYNCED");
  await pullNow(phone);
  for (const page of [mac, phone]) await has(page, [first, one, two]);
  await close(mac, phone);
});

test("TE-59 a login that fails creates nothing, here or on the server", async ({ browser }) => {
  const [mac, phone] = [await device(browser), await device(browser, "phone")];
  const name = uniqueName();
  expect(await create(mac, name)).toBe("ok");
  const [unknown, offline, email] = [uniqueName(), uniqueName(), `${uniqueName()}@demo.proofpass`];
  const nothingNew = async () => expect(await vaultsOf(name, unknown, offline, email)).toEqual([1, 0, 0, 0]);
  await nothingNew();
  expect(await unlockAs(phone, name, `${PASSPHRASE}s`)).toBe(wrongAccount);
  expect(await unlockAs(phone, unknown)).toBe(wrongAccount);
  // The same name again.
  expect(await create(phone, name.toUpperCase(), NEW)).toBe("ALREADY_EXISTS");
  await setOffline(phone, true);
  expect(await unlockAs(phone, name)).toBe("Connect to the internet to open your wallet here for the first time.");
  expect(await create(phone, offline)).toBe("NETWORK");
  expect((await dump(phone)).stores.wallets).toEqual([]);
  await nothingNew();
  // A wallet email stays on this device.
  await setOffline(phone, false);
  expect(await create(phone, email, PASSPHRASE, {})).toBe("ok");
  await addCredential(phone);
  expect((await look(phone)).sync).toBe("OFF");
  await nothingNew();
  await close(mac, phone);
});

test("TE-59 after a new passphrase elsewhere the old one locks this device, and nothing is lost", async ({ browser }) => {
  const { mac, phone, name, first } = await twoDevices(browser);
  await setOffline(phone, true);
  const offline = await addCredential(phone);
  await act(phone, "lock");
  await changePassphrase(mac, name);
  await setOffline(phone, false);

  expect(await unlockAs(phone, name)).toBe("ok");
  await expect.poll(async () => (await look(phone)).lockReason).toBe("PASSPHRASE_CHANGED");
  expect(await look(phone)).toMatchObject({ status: "LOCKED", hasKey: false, credentials: [] });
  expect(await unlockAs(phone, name, NEW)).toBe("ok");
  await has(phone, [first, offline]);
  await expectSync(phone, "SYNCED");
  // From now on the new one opens it here too, also without the network.
  await setOffline(phone, true);
  await act(phone, "lock");
  expect(await unlockAs(phone, name)).not.toBe("ok");
  expect(await unlockAs(phone, name, NEW)).toBe("ok");
  await close(mac, phone);
});

test("TE-59 an older copy from the server is refused and changes nothing", async ({ browser }) => {
  const { mac, phone, first } = await twoDevices(browser);
  const old: unknown = await (await phone.request.get("/api/v1/vault")).json();
  const second = await addCredential(phone);
  await expectSync(phone, "SYNCED");
  const before = (await dump(phone)).stores.wallets;
  await phone.context().route(VAULT, (route) =>
    route.request().method() === "GET" ? route.fulfill({ json: old }) : route.continue(),
  );
  await pullNow(phone);
  await expectSync(phone, "ROLLED_BACK");
  expect((await dump(phone)).stores.wallets).toEqual(before);
  await has(phone, [first, second]);

  // A changed copy with a higher version is not accepted either.
  await phone.context().unroute(VAULT);
  await phone.context().route(VAULT, (route) =>
    route.request().method() === "GET" ? route.fulfill({ json: { ...(old as object), version: 99 } }) : route.continue(),
  );
  await pullNow(phone);
  await expectSync(phone, "UNREADABLE");
  expect((await dump(phone)).stores.wallets).toEqual(before);
  await close(mac, phone);
});

test("TE-59 the session is renewed while it is used, and its end locks the wallet", async ({ browser }) => {
  const { mac, phone, name, first } = await twoDevices(browser);
  const cookie = async () => (await phone.context().cookies(`${PLATFORM}/api/v1/vault`)).find((c) => c.name === "pp_vault");
  expect(await phone.context().cookies(`${PLATFORM}/api/v1/requests/x`)).toEqual([]);
  const before = (await cookie())!.expires;
  await phone.waitForTimeout(2_100);
  const read = phone.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/vault");
  await pullNow(phone);
  expect((await read).status()).toBe(304);
  await expect.poll(async () => (await cookie())!.expires - before).toBeGreaterThan(1.5);

  // The twelve hours are over.
  const { vaultId } = (await (await phone.request.get("/api/v1/vault")).json()) as { vaultId: string };
  await sql`update platform.holder_sessions set expires_at = now() where vault_id = ${vaultId}`;
  await pullNow(phone);
  await expect.poll(async () => (await look(phone)).lockReason).toBe("SESSION_ENDED");
  expect(await look(phone)).toMatchObject({ status: "LOCKED", hasKey: false, username: name });
  expect(await unlockAs(phone, "")).toBe("ok");
  await expectSync(phone, "SYNCED");

  // Opened without the server and without a session: it stays usable and only says so.
  await act(phone, "lock");
  await phone.context().clearCookies();
  await setOffline(phone, true);
  expect(await unlockAs(phone, "")).toBe("ok");
  const offline = await addCredential(phone);
  await setOffline(phone, false);
  await pullNow(phone);
  await expectSync(phone, "PAUSED");
  await has(phone, [first, offline]);
  await act(phone, "lock");
  expect(await unlockAs(phone, "")).toBe("ok");
  await expectSync(phone, "SYNCED");
  await pullNow(mac);
  await close(mac, phone);
});

test("TE-59 a slow upload of one account never reaches the vault of the next", async ({ browser }) => {
  const page = await device(browser);
  const [one, two] = [uniqueName(), uniqueName()];
  expect(await create(page, one)).toBe("ok");
  await expectSync(page, "SYNCED");
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  let writes = 0;
  await page.context().route(VAULT, async (route) => {
    if (route.request().method() === "PUT" && ++writes === 1) await held;
    await route.continue();
  });
  const first = await addCredential(page);
  await expect.poll(() => writes).toBe(1);
  await act(page, "signOut");
  const next = create(page, two);
  await page.waitForTimeout(500);
  release();
  expect(await next).toBe("ok");
  const second = await addCredential(page);
  await expectSync(page, "SYNCED");
  await has(page, [second]);

  // Another device sees each account as it was left.
  const phone = await device(browser, "phone");
  expect(await unlockAs(phone, two)).toBe("ok");
  await has(phone, [second]);
  await act(phone, "signOut");
  await openWalletPage(phone);
  expect(await unlockAs(phone, one)).toBe("ok");
  await has(phone, [first]);
  await close(page, phone);
});

test("TE-59 a second tab shows what the first one synced", async ({ browser }) => {
  const { mac, phone, name, first } = await twoDevices(browser);
  const tab = await mac.context().newPage();
  await openWalletPage(tab);
  expect(await unlockAs(tab, name)).toBe("ok");
  await expectSync(tab, "SYNCED");
  const second = await addCredential(mac);
  await expectSync(mac, "SYNCED");
  await pullNow(tab);
  await has(tab, [first, second]);
  await close(mac, phone);
});

// From here on everything is done by hand on the screens, with real credentials and real proofs.

/** The next time that this device stores its wallet on the server. */
const stored = (page: Page) =>
  page.waitForResponse(
    (r) => r.request().method() === "PUT" && new URL(r.url()).pathname === "/api/v1/vault" && r.ok(),
    { timeout: 60_000 },
  );
/** The first login on another device. */
async function openOnPhone(phone: Page, name: string): Promise<void> {
  await phone.goto("/wallet");
  await expect(phone).toHaveURL(/\/wallet\/setup/);
  await phone.getByRole("link", { name: "Log in", exact: true }).click();
  await logIn(phone, name);
  await expect(phone.getByRole("heading", { name: "My credentials" })).toBeVisible();
}
async function answer(page: Page, link: string): Promise<void> {
  await page.goto(link);
  await unlock(page);
  await expect(page.getByRole("heading", { name: "Verification request" })).toBeVisible();
  await page.getByRole("button", { name: "Approve and share" }).click();
}
/** Every row of the three databases as text, the platform first. */
async function everythingStored(): Promise<string[]> {
  const found: string[] = [];
  for (const [url, schema] of [
    [urlFor("pp_platform"), "platform"],
    [urlFor("pp_issuer"), "issuer"],
    [urlFor("pp_issuer", TEST_BRIDGE_DB), "issuer"],
  ] as const) {
    const db = postgres(url, { max: 1 });
    const tables = await db`select table_name as name from information_schema.tables where table_schema = ${schema}`;
    expect(tables.length).toBeGreaterThan(3);
    let text = "";
    for (const { name } of tables)
      for (const { row } of await db`select t::text as row from ${db(schema)}.${db(name as string)} t`) text += `${row}\n`;
    found.push(text);
    await db.end();
  }
  return found;
}

test("TE-59 a marksheet added on the Mac is presented from the phone, and only vault calls carry its cookie", async ({
  browser,
  browserName,
}) => {
  test.setTimeout(180_000);
  const [mac, phone, verifier] = [await openPage(browser), await device(browser, "phone"), await openPage(browser)];
  const name = holderName(mac);
  const calls: Promise<{ url: string; cookie: string }>[] = [];
  for (const page of [mac, phone])
    page.context().on("requestfinished", (r) => {
      if (r.url().startsWith("http")) calls.push(r.allHeaders().then((h) => ({ url: r.url(), cookie: h.cookie ?? "" })));
    });
  await mac.goto("/wallet/setup?mode=signup");
  await createWallet(mac, name);
  await expect(mac.getByRole("heading", { name: "My credentials" })).toBeVisible();
  const upload = stored(mac);
  await addMarksheet(mac);
  await upload;

  await openOnPhone(phone, name);
  await expect(credential(phone, "Marksheet")).toBeVisible();
  await signInVerifier(verifier);
  await answer(phone, await askFor(verifier, /class 12/i));
  await expect(phone.getByRole("heading", { name: "Shared" })).toBeVisible();
  await expect(verifier.getByText("VERIFIED", { exact: true }).first()).toBeVisible();

  const isVault = (url: string) => /^\/api\/v1\/vault(\/|$)/.test(new URL(url).pathname);
  const seen = await Promise.all(calls);
  for (const part of ["/presentation", "/attest/", "/api/v1/requests/"])
    expect(seen.some((c) => c.url.includes(part))).toBe(true);
  // Only Chromium shows the cookies of a request.
  if (browserName === "chromium") expect(seen.some((c) => isVault(c.url) && c.cookie.includes("pp_vault"))).toBe(true);
  expect(seen.filter((c) => !isVault(c.url) && c.cookie.includes("pp_vault")).map((c) => c.url)).toEqual([]);
  // In every engine: what the browser would send, also to the calls of the inbox and the extension.
  const more = ["wallet/inbox", "ext/requests", "ext/requests/x/result", "auth/me"].map((p) => `${PLATFORM}/api/v1/${p}`);
  const wouldSend = async (url: string) => (await phone.context().cookies(url)).some((c) => c.name === "pp_vault");
  expect(await wouldSend(`${PLATFORM}/api/v1/vault`)).toBe(true);
  for (const url of new Set([...seen.map((c) => c.url), ...more])) if (!isVault(url)) expect(await wouldSend(url), url).toBe(false);

  // No server holds the passphrase or the username, and the platform none of the facts that were not shared.
  const [platform, ...issuers] = await everythingStored();
  const forms = (secret: string) => [secret, Buffer.from(secret).toString("hex"), Buffer.from(secret).toString("base64url")];
  for (const text of [platform!, ...issuers])
    for (const secret of [PASSPHRASE, name].flatMap(forms)) expect(text.includes(secret)).toBe(false);
  for (const secret of ["81.50", "Demo Holder Two"].flatMap(forms)) expect(platform!.includes(secret)).toBe(false);
  await close(mac, phone, verifier);
});

test("TE-59 a credential that the college revokes is rejected from both devices", async ({ browser }) => {
  test.setTimeout(180_000);
  const [mac, phone] = [await openPage(browser), await device(browser, "phone")];
  const [issuer, verifier] = [await openPage(browser), await openPage(browser)];
  await Promise.all([signInIssuer(issuer), signInVerifier(verifier)]);
  const upload = stored(mac);
  const { credentialId } = await receiveCredential(mac, issuer, "001");
  await upload;
  await openOnPhone(phone, holderName(mac));
  await expect(credential(phone, "Student enrolment")).toBeVisible();

  await revokeCredential(issuer, credentialId);
  for (const page of [mac, phone]) {
    await answer(page, await askFor(verifier, /Student discount/));
    await expect(page.getByRole("heading", { name: "Rejected" })).toBeVisible();
    await expect(verifier.getByText("REJECTED", { exact: true }).first()).toBeVisible();
  }
  await close(mac, phone, issuer, verifier);
});

test("TE-59 the network fails right after an offer is accepted: the credential stays, and is synced later", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const [mac, phone, issuer] = [await openPage(browser), await device(browser, "phone"), await openPage(browser)];
  await signInIssuer(issuer);
  const { link } = await createInvite(issuer, "002");
  await mac.goto("/wallet/setup?mode=signup");
  await createWallet(mac);
  await expect(mac.getByRole("heading", { name: "My credentials" })).toBeVisible();
  await mac.goto(link);
  await unlock(mac);
  await setOffline(mac, true);
  await mac.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(mac).toHaveURL(`${PLATFORM}/wallet`);
  await expect(credential(mac, "Student enrolment")).toBeVisible();
  // It is really stored here, and the server does not have it yet.
  await mac.goto("/wallet");
  await unlock(mac);
  await expect(credential(mac, "Student enrolment")).toBeVisible();
  await openOnPhone(phone, holderName(mac));
  await expect(phone.getByText("No credentials yet").first()).toBeVisible();

  const upload = stored(mac);
  await setOffline(mac, false);
  await pullNow(mac);
  await upload;
  await pullNow(phone);
  await expect(credential(phone, "Student enrolment")).toBeVisible();
  await close(mac, phone, issuer);
});
