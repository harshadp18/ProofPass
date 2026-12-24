/** TE-34 and TE-36: the brand link and "Sign out" in every portal. Nothing is issued here. */
import { expect, test, type Page } from "@playwright/test";
import {
  adminPassword,
  BRIDGE,
  bridgePassword,
  ISSUER,
  issuerPassword,
  PLATFORM,
  verifierPassword,
} from "./env";
import { createWallet, openPage, PASSPHRASE, signIn, submitPassphrase, unlock } from "./helpers";

const ISSUER_BRAND = /^ProofPass Issuer · /;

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
  await expect(other).toHaveURL(/\/wallet\/unlock/);
  await other.close();

  // The wallet is locked and not deleted: the same passphrase still opens it.
  await page.getByRole("link", { name: /wallet/i }).locator("visible=true").first().click();
  await expect(page).toHaveURL(/\/wallet\/unlock/);
  await submitPassphrase(page);
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();

  // These pages have their own redirect for a locked wallet.
  for (const path of ["/wallet/document", "/wallet/settings"]) {
    await page.goto(path);
    await unlock(page);
    await expect(page).toHaveURL(PLATFORM + path);
    await signOutOfWallet(page);
    await page.waitForTimeout(1_000);
    await expect(page).toHaveURL(`${PLATFORM}/`);
  }

  // Phone: the brand and the menu are in another header.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/wallet");
  await unlock(page);
  await page.getByRole("link", { name: "ProofPass", exact: true }).click();
  await expect(page).toHaveURL(`${PLATFORM}/`);
  await page.goBack();
  await signOutOfWallet(page);

  // Another account: only after a confirmation is the old wallet deleted.
  await page.goto("/wallet");
  await page.getByRole("button", { name: "Switch account or reset" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("are deleted from this device");
  const confirm = dialog.getByRole("button", { name: "Reset wallet" });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Unlock" })).toBeVisible();
  await page.getByRole("button", { name: "Switch account or reset" }).click();
  await dialog.getByRole("textbox").fill("DELETE");
  await confirm.click();
  await expect(page).toHaveURL(/\/wallet\/setup/);
  await page.getByLabel("Username").fill("sam");
  await page.getByLabel("Passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: "Create wallet" }).click();
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();
  await openMenu(page);
  await expect(page.getByText("@sam").locator("visible=true")).toBeVisible();
  expect(consoleErrors).toEqual([]);
  await page.context().close();
});
