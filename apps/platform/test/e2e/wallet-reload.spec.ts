/** TE-61: a page reload does not lock the wallet, and everything else still does (DV-81). Sync on or off. */
import { expect, test, type Page } from "@playwright/test";
import { PLATFORM } from "./env";
import { credential, lockWallet, PASSPHRASE } from "./helpers";
import { act, addCredential, create, device, dump, look, openWalletPage, uniqueName, unlockAs } from "./wallet-hooks";

const KEY = "pp_reload";
const MINUTE = 60_000;
const LOCKED = { status: "LOCKED", hasKey: false, credentials: [], receipts: [] };
type Half = { id: string; tabs: Record<string, { box: unknown; lastActivity: number; hadSession: boolean }> };
const stored = async (page: Page) =>
  (await dump(page)).stores.meta!.find((m) => m.key === "reload")?.value as Half | undefined;
const secretOf = (page: Page) => page.evaluate((key) => sessionStorage.getItem(key), KEY);
/** Neither half is left. */
const expectNoHalves = async (page: Page) => {
  await expect.poll(() => stored(page)).toBeUndefined();
  expect(await secretOf(page)).toBeNull();
};
/** The person did nothing for `ms`, and no timer of the page noticed: it was closed or asleep. */
const leaveAlone = async (page: Page, ms: number) => {
  await page.goto("/offline");
  await page.evaluate(async (by) => {
    const db = await new Promise<IDBDatabase>((done) => {
      const open = indexedDB.open("proofpass-wallet");
      open.onsuccess = () => done(open.result);
    });
    const meta = db.transaction("meta", "readwrite").objectStore("meta");
    await new Promise<void>((done) => {
      const read = meta.get("reload");
      read.onsuccess = () => {
        const value = read.result as Half;
        for (const tab of Object.values(value.tabs)) tab.lastActivity -= by;
        meta.put(value, "reload").onsuccess = () => done();
      };
    });
    db.close();
  }, ms);
};

async function openOne(page: Page, name = uniqueName()) {
  // The request page sends a closed wallet to the setup. That has to be over first.
  await page.waitForURL(/\/wallet\/setup/);
  expect(await create(page, name)).toBe("ok");
  const id = await addCredential(page);
  await expect(page.getByRole("heading", { name: "Verification request" })).toBeVisible();
  return { name, id };
}

test("TE-61 a reload keeps the wallet open, and what is stored for it opens nothing alone", async ({ browser }) => {
  const page = await device(browser);
  const { name, id } = await openOne(page);
  const urls: string[] = [];
  page.on("framenavigated", (frame) => urls.push(frame.url()));
  await page.reload();
  await page.waitForFunction(() => "proofpassTest" in window);
  await expect.poll(async () => (await look(page)).status).toBe("UNLOCKED");
  expect(await look(page)).toMatchObject({ username: name, credentials: [id] });
  // Other pages too, and a change is still saved.
  const second = await addCredential(page);
  for (const path of ["/wallet/settings", "/wallet/activity", "/wallet"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page).toHaveURL(PLATFORM + path);
  }
  expect(urls.filter((u) => /unlock|setup/.test(u))).toEqual([]);
  await openWalletPage(page);
  expect((await look(page)).credentials).toEqual([id, second].sort());

  // One half in each storage, and no key, passphrase or decrypted data in either.
  const [tab, secret] = (await secretOf(page))!.split(".") as [string, string];
  const all = await dump(page);
  expect(Object.keys((await stored(page))!.tabs)).toEqual([tab]);
  expect(JSON.stringify(all.stores)).not.toContain(secret);
  for (const text of [PASSPHRASE, "Zebra", id]) expect(JSON.stringify(all)).not.toContain(text);
  const extractable = await page.evaluate(
    () =>
      (window as unknown as { proofpassTest: { wallet: { getState(): { key: CryptoKey } } } }).proofpassTest.wallet.getState()
        .key.extractable,
  );
  expect(extractable).toBe(false);

  // Another secret opens nothing, and then both halves go.
  await page.evaluate(([key, value]) => sessionStorage.setItem(key!, value!), [KEY, `${tab}.${"A".repeat(43)}`]);
  await openWalletPage(page);
  expect(await look(page)).toMatchObject({ ...LOCKED, username: name });
  await expectNoHalves(page);
  await page.context().close();
});

test("TE-61 a reload after 5 idle minutes asks for the passphrase", async ({ browser }) => {
  const page = await device(browser);
  const { name, id } = await openOne(page);
  await leaveAlone(page, 4 * MINUTE);
  await openWalletPage(page);
  expect(await look(page)).toMatchObject({ status: "UNLOCKED", credentials: [id] });
  // The reload itself is no activity: 4 and 1 minutes are 5.
  await leaveAlone(page, MINUTE);
  await page.goto("/wallet");
  await expect(page.getByRole("heading", { name: "Unlock your wallet" })).toBeVisible();
  await expectNoHalves(page);
  // A time in the future is no activity either.
  await openWalletPage(page);
  expect(await unlockAs(page, name)).toBe("ok");
  await leaveAlone(page, -MINUTE);
  await openWalletPage(page);
  expect(await look(page)).toMatchObject(LOCKED);
  await expectNoHalves(page);
  await page.context().close();
});

test("TE-61 the wallet locks after 5 minutes, idle or hidden, and not before", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: PLATFORM });
  const page = await context.newPage();
  await page.clock.install();
  await openWalletPage(page);
  const { name } = await openOne(page);
  const hide = (hidden: boolean) =>
    page.evaluate((h) => {
      Object.defineProperty(document, "hidden", { configurable: true, value: h });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await hide(true);
  await page.clock.runFor(4 * MINUTE);
  expect((await look(page)).status).toBe("UNLOCKED");
  await page.clock.runFor(MINUTE + 10_000);
  expect(await look(page)).toMatchObject(LOCKED);
  await expectNoHalves(page);
  await hide(false);
  expect(await unlockAs(page, name)).toBe("ok");
  await page.clock.runFor(4 * MINUTE);
  expect((await look(page)).status).toBe("UNLOCKED");
  // Activity is noted for the next page load.
  await page.keyboard.press("Shift");
  await page.clock.runFor(10_000);
  await expect.poll(async () => Object.values((await stored(page))!.tabs)[0]!.lastActivity > (await page.evaluate(() => Date.now())) - 30_000).toBe(true);
  await page.clock.runFor(5 * MINUTE);
  expect(await look(page)).toMatchObject(LOCKED);
  await context.close();
});

test("TE-61 a lock in one tab stops the others from opening after a reload", async ({ browser }) => {
  const page = await device(browser);
  const { name, id } = await openOne(page);
  const other = await page.context().newPage();
  // A new tab starts locked, also while the first one is open.
  await openWalletPage(other);
  expect(await look(other)).toMatchObject({ ...LOCKED, username: name });
  expect(await secretOf(other)).toBeNull();
  expect(await unlockAs(other, name)).toBe("ok");
  await expect.poll(async () => Object.keys((await stored(page))!.tabs).length).toBe(2);
  for (const tab of [page, other]) {
    await openWalletPage(tab);
    expect(await look(tab)).toMatchObject({ status: "UNLOCKED", credentials: [id] });
  }

  await page.goto("/wallet");
  await lockWallet(page);
  await expectNoHalves(page);
  // Activity in the other tab does not bring its half back.
  await other.keyboard.press("Shift");
  await other.waitForTimeout(6_000);
  expect(await stored(other)).toBeUndefined();
  await openWalletPage(other);
  expect(await look(other)).toMatchObject(LOCKED);
  await expectNoHalves(other);
  await page.context().close();
});

test("TE-61 a closed tab and a copied tab start locked", async ({ browser }) => {
  const page = await device(browser);
  const { name, id } = await openOne(page);
  // The browser copies sessionStorage into a tab that a page opens, as it does for a duplicate.
  const opened = page.context().waitForEvent("page");
  await page.evaluate((url) => void window.open(url), `/wallet/r/${"A".repeat(22)}`);
  const copy = await opened;
  await copy.waitForFunction(() => {
    const hooks = (window as unknown as { proofpassTest?: { wallet: { getState(): { status: string } } } }).proofpassTest;
    return hooks && hooks.wallet.getState().status !== "LOADING";
  });
  expect(await look(copy)).toMatchObject(LOCKED);
  expect(await secretOf(copy)).toBeNull();
  // The first tab is not affected.
  await openWalletPage(page);
  expect(await look(page)).toMatchObject({ status: "UNLOCKED", credentials: [id] });

  await page.close();
  await openWalletPage(copy);
  expect(await look(copy)).toMatchObject({ ...LOCKED, username: name });
  await copy.context().close();
});

test("TE-61 signing out, another account and removing a wallet delete both halves", async ({ browser }) => {
  const page = await device(browser);
  const [one, two] = [uniqueName(), uniqueName()];
  await openOne(page, one);
  await act(page, "signOut");
  await expectNoHalves(page);
  await openWalletPage(page);
  expect(await look(page)).toMatchObject({ ...LOCKED, username: null });

  // Another account in a second tab: the first tab loses the wallet at once, and after a reload too.
  expect(await unlockAs(page, one)).toBe("ok");
  const first = (await stored(page))!.id;
  const other = await page.context().newPage();
  await openWalletPage(other);
  await act(other, "signOut");
  await openWalletPage(other);
  const { id } = await openOne(other, two);
  const halves = (await stored(other))!;
  expect(halves.id).not.toBe(first);
  expect(Object.keys(halves.tabs)).toHaveLength(1);
  await openWalletPage(page);
  expect(await look(page)).toMatchObject({ ...LOCKED, username: two });
  expect(await secretOf(page)).toBeNull();
  // The tab with the open account still survives a reload.
  await openWalletPage(other);
  expect(await look(other)).toMatchObject({ status: "UNLOCKED", credentials: [id] });

  await act(other, "reset");
  await expectNoHalves(other);
  await openWalletPage(other);
  expect(await look(other)).toMatchObject({ ...LOCKED, username: null });
  await page.context().close();
});

for (const late of ["before", "after"] as const)
  test(`TE-61 a lock while another page is still loading leads to the unlock page: it arrives ${late} the unlock page`, async ({
    browser,
  }) => {
    const page = await device(browser);
    await openOne(page);
    await page.goto("/wallet");
    await expect(credential(page, "Student enrolment")).toBeVisible();
    const slow = (part: string, ms: number) =>
      page.route(new RegExp(`/wallet/${part}.*_rsc`), async (route) => {
        await new Promise((done) => setTimeout(done, ms));
        await route.continue().catch(() => undefined);
      });
    await slow("credentials/", late === "before" ? 700 : 2_000);
    await slow("unlock", late === "before" ? 1_500 : 0);
    await credential(page, "Student enrolment").click();
    await lockWallet(page);
    await page.context().close();
  });
