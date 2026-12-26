/** TE-34, TE-36 and TE-57: the brand link and "Sign out" in every portal. Nothing is issued here. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  adminPassword,
  BRIDGE,
  bridgePassword,
  ISSUER,
  issuerPassword,
  PLATFORM,
  verifierPassword,
} from "./env";
import { createWallet, holderName, logIn, openPage, PASSPHRASE, SYNC, signIn, unlock } from "./helpers";

const ISSUER_BRAND = /^ProofPass Issuer · /;

/** A name field is empty, keeps what is typed, and stays empty after Backspace (TE-57). */
async function typesAndDeletes(page: Page, field: Locator, first: string, second: string) {
  await expect(field).toHaveValue("");
  await expect(field).toHaveAttribute("autocomplete", "off");
  await field.click();
  await field.pressSequentially(first);
  await expect(field).toHaveValue(first);
  await field.press("Backspace");
  await expect(field).toHaveValue(first.slice(0, -1));
  for (let i = 1; i < first.length; i++) await field.press("Backspace");
  await expect(field).toHaveValue("");
  await page.waitForTimeout(800);
  await expect(field).toHaveValue("");
  await field.pressSequentially(second);
  await expect(field).toHaveValue(second);
}

for (const { portal, origin, home, login, email, password, brand, tab } of [
  {
    portal: "verifier",
    origin: PLATFORM,
    home: "/verify",
    login: "/verify/login",
    email: "recruiter@demo.proofpass",
    password: verifierPassword,
    brand: "ProofPass Verify",
    tab: "New request",
  },
  {
    portal: "admin",
    origin: PLATFORM,
    home: "/admin",
    login: "/admin/login",
    email: "admin@demo.proofpass",
    password: adminPassword,
    brand: "ProofPass Admin",
    tab: "Approvals",
  },
  {
    portal: "college",
    origin: ISSUER,
    home: "/",
    login: "/login",
    email: "college-admin@demo.proofpass",
    password: issuerPassword,
    brand: ISSUER_BRAND,
    tab: "Credentials",
  },
  {
    portal: "bridge",
    origin: BRIDGE,
    home: "/",
    login: "/login",
    email: "bridge-admin@demo.proofpass",
    password: bridgePassword,
    brand: ISSUER_BRAND,
    tab: "Credentials",
  },
])
  test(`TE-34 the brand opens the main page and "Sign out" ends the session: ${portal}`, async ({
    browser,
  }) => {
    const consoleErrors: string[] = [];
    const page = await openPage(browser, consoleErrors);
    await page.goto(origin + login);
    await page.getByRole("link", { name: /^ProofPass( Issuer)?$/ }).click();
    await expect(page).toHaveURL(`${PLATFORM}/`);

    await signIn(page, origin + login, email, password());
    await expect(page).toHaveURL(origin + home);
    await page.getByRole("link", { name: brand }).click();
    await expect(page).toHaveURL(`${PLATFORM}/`);

    // The session is still there, and the first tab stays the home of the portal.
    await page.goto(origin + home);
    await page.getByRole("link", { name: tab, exact: true }).click();
    await expect(page).toHaveURL(origin + home);
    const me = () => page.request.get(`${origin}/api/v1/auth/me`).then((r) => r.status());
    expect(await me()).toBe(200);
    expect(consoleErrors.filter((e) => !e.includes("401"))).toEqual([]);

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(login);
    // TE-57: the form starts empty and the email field obeys Backspace.
    await expect(page.getByLabel("Password")).toHaveValue("");
    await typesAndDeletes(page, page.getByLabel("Email"), email, "other@demo.proofpass");
    await page.getByLabel("Email").fill("");
    expect(await me()).toBe(401);
    await page.goto(origin + home);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    await page.context().close();
  });

const openMenu = (page: Page) => page.getByLabel("Account menu").locator("visible=true").click();
const signOutOfWallet = async (page: Page) => {
  await openMenu(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page).toHaveURL(`${PLATFORM}/`);
};

test("TE-36 signing out of the wallet keeps it on the device, and another account can be used", async ({
  browser,
}) => {
  const consoleErrors: string[] = [];
  const page = await openPage(browser, consoleErrors);
  await page.goto("/wallet/setup");
  await createWallet(page);
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();

  // The brand leaves the wallet open: only the page changes.
  await page.getByRole("link", { name: "ProofPass Wallet" }).click();
  await expect(page).toHaveURL(`${PLATFORM}/`);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();

  // A second tab is locked together with the first.
  const other = await page.context().newPage();
  await other.goto("/wallet");
  await unlock(other);
  await expect(other.getByRole("heading", { name: "My credentials" })).toBeVisible();

  await signOutOfWallet(page);
  // No page of the wallet pulls the person back to the unlock screen.
  await page.waitForTimeout(1_500);
  await expect(page).toHaveURL(`${PLATFORM}/`);
  await expect(other).toHaveURL(/\/wallet\/setup\?mode=login/);
  await other.close();

  // The wallet is locked and not deleted: the same passphrase still opens it.
  await page.getByRole("link", { name: /wallet/i }).locator("visible=true").first().click();
  await expect(page).toHaveURL(/\/wallet\/setup\?mode=login/);
  await logIn(page);
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();
  await signOutOfWallet(page);

  // These pages have their own redirect for a closed wallet.
  for (const path of ["/wallet/document", "/wallet/settings"]) {
    await page.goto(path);
    await logIn(page);
    await expect(page).toHaveURL(PLATFORM + path);
    await signOutOfWallet(page);
    await page.waitForTimeout(1_000);
    await expect(page).toHaveURL(`${PLATFORM}/`);
  }

  // Phone: the brand and the menu are in another header.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/wallet");
  await logIn(page);
  // The login page has the same link, so the wallet must be open first.
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();
  await page.getByRole("link", { name: "ProofPass", exact: true }).click();
  await expect(page).toHaveURL(`${PLATFORM}/`);
  await page.goBack();
  await signOutOfWallet(page);

  // "Use another account" deletes nothing and asks nothing.
  await page.goto("/wallet");
  await logIn(page);
  await openMenu(page);
  await page.getByRole("button", { name: "Lock wallet" }).locator("visible=true").click();
  await page.getByRole("button", { name: "Use another account" }).click();
  await logIn(page);
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();

  // Only after a confirmation is this wallet removed. Without a copy on the server it needs the word.
  await openMenu(page);
  await page.getByRole("button", { name: "Lock wallet" }).locator("visible=true").click();
  const removal = page.getByRole("button", { name: "Remove this wallet from this browser" });
  await removal.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(SYNC ? "You can log in again at any time." : "are deleted from this device");
  const confirm = dialog.getByRole("button", { name: "Remove wallet" });
  if (!SYNC) await expect(confirm).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Unlock" })).toBeVisible();
  await removal.click();
  if (!SYNC) await dialog.getByRole("textbox").fill("DELETE");
  await confirm.click();
  await expect(page).toHaveURL(SYNC ? /\/wallet\/setup\?mode=login/ : /\/wallet\/setup\?mode=signup/);
  if (SYNC) await page.getByRole("link", { name: "Sign up" }).click();
  await expect(page.getByRole("heading", { name: "Create your wallet" })).toBeVisible();
  const second = `${holderName(page)}-2`;
  await page.getByLabel("Username").fill(second);
  await page.getByLabel("Passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: "Create wallet" }).click();
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();
  await openMenu(page);
  await expect(page.getByText(`@${second}`).locator("visible=true")).toBeVisible();
  expect(consoleErrors).toEqual([]);
  await page.context().close();
});

test("TE-57 after signing out the wallet form is empty, and Backspace is never undone", async ({
  browser,
}) => {
  const page = await openPage(browser);
  // Each tab of the same page starts empty.
  await page.goto("/wallet/setup?mode=signup");
  await page.getByLabel("Username").fill("someone");
  await page.getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(/mode=login/);
  await expect(page.getByLabel("Wallet email")).toHaveValue("");
  await page.getByLabel("Wallet email").fill("someone@demo.proofpass");
  await page.getByRole("link", { name: "Sign up" }).click();
  await expect(page.getByLabel("Username")).toHaveValue("");

  await page.goto("/wallet/setup");
  await createWallet(page);
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();
  await signOutOfWallet(page);

  await page.goto("/wallet/unlock");
  // Give the page time to read the wallet on this device: the stored name must not appear.
  await expect(page).toHaveURL(/\/wallet\/setup\?mode=login/);
  await expect(page.getByRole("button", { name: "Log in" })).toBeEnabled();
  await page.waitForTimeout(1_000);
  await expect(page.getByLabel("Passphrase")).toHaveValue("");
  await typesAndDeletes(page, page.getByLabel("Username"), holderName(page), "sam");
  // The name decides: another name does not open the wallet, the right one does.
  await page.getByLabel("Passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Username or passphrase is wrong.")).toBeVisible();
  await logIn(page);
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();
  await page.context().close();
});
