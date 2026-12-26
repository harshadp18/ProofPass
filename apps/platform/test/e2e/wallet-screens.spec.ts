/** TE-60: the screens of a synced wallet (DV-80). Only with `E2E_WALLET_SYNC=true`. */
import { expect, test, type Page } from "@playwright/test";
import { PLATFORM } from "./env";
import { createWallet, logIn, PASSPHRASE, SYNC } from "./helpers";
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
  uniqueName,
  unlockAs,
} from "./wallet-hooks";

test.skip(!SYNC, "E2E_WALLET_SYNC is not set");

const NEW = `${PASSPHRASE} new`;
const API = "**/api/v1/vault{,/**}";
const setOffline = (page: Page, offline: boolean) =>
  offline ? page.context().route(API, (route) => route.abort()) : page.context().unroute(API);
const home = (page: Page) => expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();
/** Moves inside the app, as its links do: a page load would lock the wallet. */
const go = (page: Page, path: string) =>
  // The redirect after an unlock may still be on its way and win: then it moves again.
  expect(async () => {
    await page.evaluate(
      (to) => (window as unknown as { next: { router: { push(p: string): void } } }).next.router.push(to),
      path,
    );
    await expect(page).toHaveURL(PLATFORM + path, { timeout: 10_000 });
    await page.waitForTimeout(300);
    expect(page.url()).toBe(PLATFORM + path);
  }).toPass();
const toHome = async (page: Page) => {
  await go(page, "/wallet");
  await home(page);
};
const toSettings = async (page: Page) => {
  await go(page, "/wallet/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
};
const lockIt = async (page: Page) => {
  await page.getByLabel("Account menu").locator("visible=true").click();
  await page.getByRole("button", { name: "Lock wallet" }).locator("visible=true").click();
  await expect(page.getByRole("heading", { name: "Unlock your wallet" })).toBeVisible();
};
const wallets = async (page: Page) => (await dump(page)).stores.wallets!.length;

/** A wallet that is only on this device, as every wallet was before DV-80. */
async function localWallet(page: Page, name: string): Promise<string> {
  expect(await create(page, name, PASSPHRASE, {})).toBe("ok");
  const id = await addCredential(page);
  await toHome(page);
  return id;
}

test("TE-60 sign up, log in on a second device, and what a wrong or first offline login says", async ({ browser }) => {
  const [mac, phone] = [await device(browser), await device(browser)];
  const name = uniqueName();
  // Without the server nothing is created.
  await mac.goto("/wallet/setup?mode=signup");
  await expect(mac.getByText("ProofPass stores an encrypted copy that it cannot read.")).toBeVisible();
  await expect(mac.getByText("Shown only on this device")).toHaveCount(0);
  await setOffline(mac, true);
  await createWallet(mac, name);
  await expect(mac.getByText("Could not reach the server")).toBeVisible();
  expect(await wallets(mac)).toBe(0);
  await setOffline(mac, false);
  await mac.getByRole("button", { name: "Create wallet" }).click();
  await home(mac);
  await toSettings(mac);
  await expect(mac.getByText("Synced.")).toBeVisible();
  await expect(mac.getByRole("heading", { name: "End-to-end encrypted vault" })).toBeVisible();

  await phone.goto("/wallet/setup?mode=signup");
  await createWallet(phone, name);
  await expect(phone.getByText("This username is taken. If it is yours, log in instead.")).toBeVisible();
  await phone.getByRole("link", { name: "Log in", exact: true }).click();
  await logIn(phone, name, NEW);
  await expect(phone.getByText("Username or passphrase is wrong.")).toBeVisible();
  await logIn(phone, uniqueName());
  await expect(phone.getByText("Username or passphrase is wrong.")).toBeVisible();
  await logIn(phone, `${uniqueName()}@demo.proofpass`);
  await expect(phone.getByText("Username or passphrase is wrong.")).toBeVisible();
  await setOffline(phone, true);
  await logIn(phone, name);
  await expect(
    phone.getByText("Connect to the internet to open your wallet here for the first time."),
  ).toBeVisible();
  expect(await wallets(phone)).toBe(0);
  await setOffline(phone, false);
  await logIn(phone, name);
  await home(phone);
  await expect(phone.getByRole("button", { name: "Turn on sync" })).toHaveCount(0);
  for (const page of [mac, phone]) await page.context().close();
});

test("TE-60 a login whose data cannot be read changes nothing here", async ({ browser }) => {
  const [mac, phone] = [await device(browser), await device(browser)];
  const name = uniqueName();
  expect(await create(mac, name)).toBe("ok");
  await phone.context().route("**/api/v1/vault/login", async (route) => {
    const response = await route.fetch();
    const vault = (await response.json()) as { box: { ct: string } };
    const ct = (vault.box.ct[0] === "A" ? "B" : "A") + vault.box.ct.slice(1);
    await route.fulfill({ response, json: { ...vault, box: { ...vault.box, ct } } });
  });
  await phone.goto("/wallet/setup?mode=login");
  await logIn(phone, name);
  await expect(phone.getByText("Your wallet data could not be read.")).toBeVisible();
  expect(await wallets(phone)).toBe(0);
  for (const page of [mac, phone]) await page.context().close();
});

test("TE-60 a wallet of one browser gets sync, and a phone with the same name joins it", async ({ browser }) => {
  const [mac, phone] = [await device(browser), await device(browser)];
  const name = uniqueName();
  const ids = [await localWallet(mac, name), await localWallet(phone, name)].sort();
  await toSettings(mac);
  await expect(mac.getByRole("heading", { name: "Browser-local encrypted vault" })).toBeVisible();
  await expect(mac.getByRole("heading", { name: "Change passphrase" })).toHaveCount(0);
  await toHome(mac);

  await expect(mac.getByText("Turn on sync to use this wallet on your other devices.")).toBeVisible();
  const dialog = (page: Page) => page.getByRole("dialog");
  const turnOn = async (page: Page, passphrase: string) => {
    await dialog(page).getByLabel("Passphrase").fill(passphrase);
    await dialog(page).getByRole("button", { name: "Turn on sync" }).click();
  };
  await mac.getByRole("button", { name: "Turn on sync" }).click();
  await expect(dialog(mac).getByLabel("Username")).toHaveValue(name);
  await turnOn(mac, NEW);
  await expect(dialog(mac).getByText("Wrong passphrase, or the wallet data has been changed.")).toBeVisible();
  // While the server can't be reached the wallet stays as it is.
  await setOffline(mac, true);
  const before = (await dump(mac)).stores.wallets;
  await turnOn(mac, PASSPHRASE);
  await expect(dialog(mac).getByText("Could not reach the server")).toBeVisible();
  expect((await dump(mac)).stores.wallets).toEqual(before);
  await setOffline(mac, false);
  await turnOn(mac, PASSPHRASE);
  await expect(dialog(mac)).toHaveCount(0);
  await expectSync(mac, "SYNCED");
  await expect(mac.getByText("Turn on sync to use this wallet")).toHaveCount(0);
  expect(await wallets(mac)).toBe(1);

  // The same person: both wallets become one.
  await phone.getByRole("button", { name: "Turn on sync" }).click();
  await turnOn(phone, PASSPHRASE);
  await expect(dialog(phone)).toHaveCount(0);
  await expectSync(phone, "SYNCED");
  await pullNow(mac);
  for (const page of [mac, phone])
    await expect.poll(async () => (await look(page)).credentials, { timeout: 20_000 }).toEqual(ids);
  for (const page of [mac, phone]) await page.context().close();
});

test("TE-60 the name of someone else is refused, and a lost answer is found again", async ({ browser }) => {
  const [mac, phone] = [await device(browser), await device(browser)];
  const [taken, free] = [uniqueName(), uniqueName()];
  expect(await create(mac, taken, NEW)).toBe("ok");
  const id = await localWallet(phone, taken);
  const dialog = phone.getByRole("dialog");
  await phone.getByRole("button", { name: "Turn on sync" }).click();
  await dialog.getByLabel("Passphrase").fill(PASSPHRASE);
  await dialog.getByRole("button", { name: "Turn on sync" }).click();
  await expect(dialog.getByText("This username is taken. Choose another one.")).toBeVisible();
  expect(await look(phone)).toMatchObject({ username: taken, sync: "OFF", credentials: [id] });

  // The account is created, but the answer never arrives: the second try continues with it.
  await phone.context().route("**/api/v1/vault/signup", async (route) => {
    await route.fetch();
    await route.abort();
  }, { times: 1 });
  await dialog.getByLabel("Username").fill(free);
  await dialog.getByRole("button", { name: "Turn on sync" }).click();
  await expect(dialog.getByText("Could not reach the server")).toBeVisible();
  expect(await look(phone)).toMatchObject({ username: taken, sync: "OFF" });
  await dialog.getByRole("button", { name: "Turn on sync" }).click();
  await expect(dialog).toHaveCount(0);
  await expectSync(phone, "SYNCED");
  expect(await look(phone)).toMatchObject({ username: free, credentials: [id] });
  expect(await wallets(phone)).toBe(1);
  await openWalletPage(mac);
  await act(mac, "signOut");
  await openWalletPage(mac);
  expect(await unlockAs(mac, free)).toBe("ok");
  expect((await look(mac)).credentials).toEqual([id]);
  for (const page of [mac, phone]) await page.context().close();
});

test("TE-60 paused sync is never called synced", async ({ browser }) => {
  const page = await device(browser);
  const name = uniqueName();
  expect(await create(page, name)).toBe("ok");
  await expectSync(page, "SYNCED");
  await act(page, "lock");
  await page.context().clearCookies();
  await setOffline(page, true);
  await expect(page.getByRole("heading", { name: "Unlock your wallet" })).toBeVisible();
  await submitPassphraseOf(page, name);
  await expect(page.getByRole("button", { name: "Unlock" })).toHaveCount(0);
  await toHome(page);
  const paused = page.getByText("Sync paused. Lock and unlock to sync again.");
  await expect(paused).toBeVisible();
  // The network is back, but there is no session, and the passphrase is not kept.
  await setOffline(page, false);
  await pullNow(page);
  await addCredential(page);
  await toSettings(page);
  await page.waitForTimeout(2_000);
  await expect(paused).toBeVisible();
  await expect(page.getByText("Synced.")).toHaveCount(0);
  await lockIt(page);
  await submitPassphraseOf(page, name);
  await expectSync(page, "SYNCED");
  await expect(paused).toHaveCount(0);
  await page.context().close();
});
async function submitPassphraseOf(page: Page, name: string, passphrase = PASSPHRASE): Promise<void> {
  await page.getByLabel("Username").fill(name);
  await page.getByLabel("Passphrase", { exact: true }).fill(passphrase);
  await page.getByRole("button", { name: "Unlock" }).click();
}

const change = async (page: Page, present: string, next: string, repeat = next) => {
  await page.getByLabel("Current passphrase").fill(present);
  await page.getByLabel("New passphrase", { exact: true }).fill(next);
  await page.getByLabel("Repeat new passphrase").fill(repeat);
  await page.getByRole("button", { name: "Change passphrase" }).click();
};

test("TE-60 a new passphrase counts on every device, and the old one locks the others", async ({ browser }) => {
  const [mac, phone] = [await device(browser), await device(browser)];
  const name = uniqueName();
  expect(await create(mac, name)).toBe("ok");
  const id = await addCredential(mac);
  await expectSync(mac, "SYNCED");
  expect(await unlockAs(phone, name)).toBe("ok");
  await toSettings(mac);
  await change(mac, NEW, `${NEW}er`);
  await expect(mac.getByText("The current passphrase is wrong.")).toBeVisible();
  await change(mac, PASSPHRASE, "short");
  await expect(mac.getByText("Use at least 12 characters.").last()).toBeVisible();
  await change(mac, PASSPHRASE, NEW, `${NEW}er`);
  await expect(mac.getByText("Passphrases do not match.")).toBeVisible();
  const before = (await dump(mac)).stores.wallets;
  await setOffline(mac, true);
  await change(mac, PASSPHRASE, NEW);
  await expect(mac.getByText("Could not reach the server")).toBeVisible();
  expect((await dump(mac)).stores.wallets).toEqual(before);
  await setOffline(mac, false);
  await change(mac, PASSPHRASE, NEW);
  await expect(mac.getByText("Passphrase changed.")).toBeVisible();
  // The next page load asks for the new one (DV-81).
  const kept = async () => ((await dump(mac)).stores.meta ?? []).some((m) => m.key === "reload");
  await expect.poll(kept).toBe(false);
  expect(await mac.evaluate(() => sessionStorage.getItem("pp_reload"))).toBeNull();

  // The other device opens its copy with the old one, asks the server, and locks.
  await act(phone, "lock");
  await submitPassphraseOf(phone, name);
  await expect(phone.getByText("Your passphrase was changed on another device.")).toBeVisible();
  await submitPassphraseOf(phone, name, NEW);
  await expectSync(phone, "SYNCED");
  expect((await look(phone)).credentials).toEqual([id]);
  // This device stored the new one: it opens without the network.
  await setOffline(mac, true);
  await openWalletPage(mac);
  await expect(mac.getByRole("heading", { name: "Unlock your wallet" })).toBeVisible();
  await submitPassphraseOf(mac, name);
  await expect(mac.getByText("Wrong passphrase, or the wallet data has been changed.")).toBeVisible();
  await submitPassphraseOf(mac, name, NEW);
  await expect.poll(async () => (await look(mac)).status).toBe("UNLOCKED");
  for (const page of [mac, phone]) await page.context().close();
});

for (const arrives of [true, false])
  test(`TE-60 the connection drops during a change of passphrase, the server ${arrives ? "has" : "never got"} it`, async ({ browser }) => {
    const page = await device(browser);
    const name = uniqueName();
    expect(await create(page, name)).toBe("ok");
    const id = await addCredential(page);
    await expectSync(page, "SYNCED");
    await toSettings(page);
    const before = (await dump(page)).stores.wallets;
    await page.context().route("**/api/v1/vault/rekey", async (route) => {
      if (arrives) await route.fetch();
      await route.abort();
    });
    await change(page, PASSPHRASE, NEW);
    await expect(page.getByText("we can't tell whether your passphrase was changed")).toBeVisible();
    // The wallet stays usable, and its stored key is the old one.
    expect((await dump(page)).stores.wallets).toEqual(before);
    const later = await addCredential(page);
    await expectSync(page, "SYNCED");

    const [right, wrong] = arrives ? [NEW, PASSPHRASE] : [PASSPHRASE, NEW];
    await lockIt(page);
    await submitPassphraseOf(page, name, wrong);
    await expect(
      page.getByText(
        arrives
          ? "Your passphrase was changed on another device."
          : "Wrong passphrase, or the wallet data has been changed.",
      ),
    ).toBeVisible();
    await submitPassphraseOf(page, name, right);
    await expectSync(page, "SYNCED");
    expect((await look(page)).credentials).toEqual([id, later].sort());
    // From now on also without the network.
    await setOffline(page, true);
    await lockIt(page);
    await submitPassphraseOf(page, name, right);
    await expect.poll(async () => (await look(page)).status).toBe("UNLOCKED");
    await page.context().close();
  });

test("TE-60 the texts tell a synced wallet from one that is only here", async ({ browser }) => {
  const [mac, demo] = [await device(browser), await device(browser)];
  expect(await create(mac, uniqueName())).toBe("ok");
  const id = await addCredential(mac);
  await expectSync(mac, "SYNCED");
  expect(await create(demo, `${uniqueName()}@demo.proofpass`, PASSPHRASE, {})).toBe("ok");
  const demoId = await addCredential(demo);
  for (const [page, credential, here, there] of [
    [mac, id, /only on this device/i, "Encrypted, and synced to your devices."],
    [demo, demoId, /synced to your devices|all your devices/i, "only on this device"],
  ] as const) {
    await go(page, "/wallet/activity");
    await page.getByText("History", { exact: true }).click();
    await expect(page.getByText(there)).toBeVisible();
    await expect(page.getByText(here)).toHaveCount(0);
    await finishRequest(page, "R".repeat(22));
    await expect(page.getByText(there)).toBeVisible();
    await expect(page.getByText(here)).toHaveCount(0);
    await go(page, `/wallet/credentials/${credential}`);
    const own = page === mac ? "Remove from all your devices" : "Remove from this device";
    await page.getByRole("button", { name: own }).click();
    await expect(page.getByRole("dialog")).toContainText(page === mac ? "from all your devices" : "on this device");
    await page.getByRole("button", { name: "Cancel" }).click();
    await toSettings(page);
    await expect(page.getByRole("button", { name: "Reset wallet" })).toHaveCount(page === mac ? 0 : 1);
    await expect(page.getByRole("button", { name: "Delete wallet everywhere" })).toHaveCount(page === mac ? 1 : 0);
  }
  for (const path of ["/", "/login"]) {
    await demo.goto(path);
    await expect(demo.getByText("Encrypted with your passphrase. ProofPass cannot read it.")).toBeVisible();
    await expect(demo.getByText(/on your (own )?device/)).toHaveCount(0);
  }
  for (const page of [mac, demo]) await page.context().close();
});

test("TE-60 removing here keeps the server copy, deleting everywhere does not", async ({ browser }) => {
  const [mac, phone] = [await device(browser), await device(browser)];
  const name = uniqueName();
  expect(await create(mac, name)).toBe("ok");
  const id = await addCredential(mac);
  await expectSync(mac, "SYNCED");
  expect(await unlockAs(phone, name)).toBe("ok");
  await expectSync(phone, "SYNCED");
  const dialog = (page: Page) => page.getByRole("dialog");

  await toSettings(mac);
  await mac.getByRole("button", { name: "Remove from this device" }).click();
  await expect(dialog(mac)).toContainText("The encrypted copy on the server stays");
  await dialog(mac).getByRole("button", { name: "Remove wallet" }).click();
  await expect(mac).toHaveURL(/\/wallet\/setup/);
  expect(await wallets(mac)).toBe(0);
  await mac.goto("/wallet/setup?mode=login");
  await logIn(mac, name);
  await home(mac);
  await openWalletPage(mac);
  await expect.poll(async () => (await look(mac)).credentials).toEqual([id]);

  // What the server does not have yet would be lost, so that needs the word.
  await expectSync(mac, "SYNCED");
  await setOffline(mac, true);
  await addCredential(mac);
  await toSettings(mac);
  await mac.getByRole("button", { name: "Remove from this device" }).click();
  await expect(dialog(mac)).toContainText("The server does not have your latest changes yet.");
  await expect(dialog(mac).getByRole("button", { name: "Remove wallet" })).toBeDisabled();
  await dialog(mac).getByRole("button", { name: "Cancel" }).click();

  const remove = async (passphrase: string) => {
    await dialog(mac).getByLabel("Passphrase").fill(passphrase);
    await dialog(mac).getByLabel("Type DELETE to confirm").fill("DELETE");
    await dialog(mac).getByRole("button", { name: "Delete everywhere" }).click();
  };
  await mac.getByRole("button", { name: "Delete wallet everywhere" }).click();
  await expect(dialog(mac).getByRole("button", { name: "Delete everywhere" })).toBeDisabled();
  // Neither a wrong passphrase nor a missing network deletes anything.
  await remove(NEW);
  await expect(dialog(mac).getByText("The passphrase is wrong.")).toBeVisible();
  await remove(PASSPHRASE);
  await expect(dialog(mac).getByText("Could not reach the server")).toBeVisible();
  expect(await wallets(mac)).toBe(1);
  await setOffline(mac, false);
  await pullNow(mac);
  await expectSync(mac, "SYNCED");
  // The question is lost on its way: this device keeps its wallet.
  await mac.context().route("**/api/v1/vault", (route) => (route.request().method() === "DELETE" ? route.abort() : route.continue()));
  await remove(PASSPHRASE);
  await expect(dialog(mac).getByText("we can't tell whether the copy on the server was deleted")).toBeVisible();
  expect(await wallets(mac)).toBe(1);
  await mac.context().unroute("**/api/v1/vault");
  await remove(PASSPHRASE);
  await expect(mac).toHaveURL(/\/wallet\/setup/);
  expect(await wallets(mac)).toBe(0);
  await mac.goto("/wallet/setup?mode=login");
  await logIn(mac, name);
  await expect(mac.getByText("Username or passphrase is wrong.")).toBeVisible();
  // The other device is logged out, and its own copy is not touched.
  await pullNow(phone);
  await expect.poll(async () => (await look(phone)).status).toBe("LOCKED");
  expect(await wallets(phone)).toBe(1);
  for (const page of [mac, phone]) await page.context().close();
});

test("TE-60 another account beside this one, and removing a wallet from this browser", async ({ browser }) => {
  const page = await device(browser);
  const name = uniqueName();
  expect(await create(page, name)).toBe("ok");
  const id = await addCredential(page);
  await expectSync(page, "SYNCED");
  await act(page, "lock");
  await page.getByRole("button", { name: "Use another account" }).click();
  await expect(page.getByLabel("Username or wallet email")).toHaveValue("");
  expect(await wallets(page)).toBe(1);

  // Sign up beside it: a demo wallet, which stays here.
  await openWalletPage(page);
  const demo = `${uniqueName()}@demo.proofpass`;
  expect(await create(page, demo, PASSPHRASE, {})).toBe("ok");
  await toHome(page);
  await expect(page.getByText("This demo wallet stays on this device.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Turn on sync" })).toHaveCount(0);
  expect(await wallets(page)).toBe(2);

  // It is only here, so it asks for the word.
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Remove wallet" });
  await lockIt(page);
  await page.getByRole("button", { name: "Remove this wallet from this browser" }).click();
  await expect(dialog).toContainText("This cannot be undone.");
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("textbox").fill("DELETE");
  await confirm.click();

  // The other wallet is still here, and the server has all of it.
  await logIn(page, name);
  await home(page);
  await expectSync(page, "SYNCED");
  await lockIt(page);
  await page.getByRole("button", { name: "Remove this wallet from this browser" }).click();
  await expect(dialog).toContainText("You can log in again at any time.");
  await confirm.click();
  await expect(page).toHaveURL(/mode=login/);
  await expect.poll(() => wallets(page)).toBe(0);
  await logIn(page, name);
  await home(page);
  await expect.poll(async () => (await look(page)).credentials).toEqual([id]);

  // With a change that the server does not have it asks for the word again.
  await setOffline(page, true);
  await addCredential(page);
  await lockIt(page);
  await page.getByRole("button", { name: "Remove this wallet from this browser" }).click();
  await expect(dialog).toContainText("This cannot be undone.");
  await expect(confirm).toBeDisabled();
  await page.context().close();
});
