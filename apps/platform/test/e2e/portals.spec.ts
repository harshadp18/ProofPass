/** TE-37 to TE-39 and TE-43: one page to log in or sign up, and links that stay in this deployment (DV-63). */
import { expect, test } from "@playwright/test";
import { BRIDGE, ISSUER, issuerPassword, PARTNER, PLATFORM } from "./env";
import { createWallet, holderName, lockWallet, logIn, openPage, signIn, SYNC } from "./helpers";

test("TE-43 Open Wallet and Wallet open only the log in and sign up of the holder", async ({ browser }) => {
  const page = await openPage(browser);
  /** Both sizes of the main page have their own "Open Wallet"; the menu link exists on a desktop only. */
  const entries = [
    ["Open Wallet", 1440],
    ["Open Wallet", 390],
    ["Wallet", 1440],
  ] as const;
  const open = async (heading: string, button: string) => {
    for (const [name, width] of entries) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await page.getByRole("link", { name, exact: true }).locator("visible=true").click();
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      const tabs = page.getByRole("navigation", { name: "Log in or sign up" }).getByRole("link");
      await expect(tabs).toHaveText(["Log in", "Sign up"]);
      await expect(page.getByLabel("Username")).toBeVisible();
      await expect(page.getByLabel("Passphrase", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: button })).toBeVisible();
      await expect(page.getByText(/Verifier|Admin|Issuer/)).toHaveCount(0);
    }
  };
  await open("Create your wallet", "Create wallet");
  await createWallet(page);
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();
  await open("Unlock your wallet", "Unlock");
  await page.context().close();
});

test("TE-37 Login / Signup opens one page: user, verifier, admin, issuers", async ({ browser }) => {
  const consoleErrors: string[] = [];
  const page = await openPage(browser, consoleErrors);
  await page.goto("/");
  await page.getByRole("link", { name: "Login / Signup" }).click();
  await expect(page).toHaveURL(`${PLATFORM}/login`);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "User (Wallet)",
    "Verifier",
    "Admin",
    "Issuer",
  ]);
  const links = await page
    .getByRole("main")
    .getByRole("link")
    .evaluateAll((all) => all.map((a) => [a.getAttribute("aria-label"), (a as HTMLAnchorElement).href]));
  expect(links).toEqual([
    ["Log in: Wallet", `${PLATFORM}/wallet/unlock`],
    ["Sign up: Wallet", `${PLATFORM}/wallet/setup?mode=signup`],
    ["Log in: Verifier portal", `${PLATFORM}/verify/login`],
    ["Sign up: Verifier portal", `${PLATFORM}/verify/signup`],
    ["Log in: Admin portal", `${PLATFORM}/admin/login`],
    ["Sign up: Admin portal", `${PLATFORM}/admin/signup`],
    ["Log in: Demo College of Engineering", `${ISSUER}/login`],
    ["Sign up: Demo College of Engineering", `${ISSUER}/signup`],
    ["Log in: ProofPass Document Bridge", `${BRIDGE}/login`],
    ["Sign up: ProofPass Document Bridge", `${BRIDGE}/signup`],
  ]);

  // Every form has both tabs, and every link leads to an app of this deployment.
  const hosts = new Set([PLATFORM, ISSUER, BRIDGE, PARTNER].map((o) => new URL(o).host));
  for (const url of [
    "/",
    "/issuer",
    "/wallet/unlock",
    "/verify/login",
    "/verify/signup",
    "/admin/login",
    "/admin/signup",
    `${ISSUER}/login`,
    `${ISSUER}/signup`,
    `${BRIDGE}/login`,
    `${BRIDGE}/signup`,
  ]) {
    await page.goto(url);
    if (!["/", "/issuer"].includes(url)) {
      const tabs = page.getByRole("navigation", { name: "Log in or sign up" }).getByRole("link");
      await expect(tabs).toHaveText(["Log in", "Sign up"]);
    }
    const hrefs = await page
      .locator("a[href]")
      .evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href));
    for (const href of hrefs) expect(hosts.has(new URL(href).host), `${url} → ${href}`).toBe(true);
  }
  expect(consoleErrors).toEqual([]);
  await page.context().close();
});

test("TE-38 log in and sign up of the wallet", async ({ browser }) => {
  const page = await openPage(browser);
  await page.goto("/login");
  await page.getByRole("link", { name: "Log in: Wallet" }).click();
  // This browser has no wallet. Without sync only an account of an institution can be opened here;
  // with sync the server is asked, and it does not know the name.
  await expect(page.getByRole("heading", { name: "Log in to your wallet" })).toBeVisible();
  await page.getByLabel("Wallet email").fill("alex");
  await page.getByLabel("Passphrase", { exact: true }).fill("correct horse orbit lantern");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(
    page.getByText(
      SYNC
        ? "Username or passphrase is wrong."
        : "Enter the wallet email that your institution gave you.",
    ),
  ).toBeVisible();

  await page.getByRole("link", { name: "Sign up" }).click();
  await expect(page.getByRole("heading", { name: "Create your wallet" })).toBeVisible();
  await createWallet(page);
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();

  // An open wallet stays open on this way (DV-81), so it is locked first.
  await lockWallet(page);
  // Now "Log in" unlocks it, and "Sign up" makes one more wallet beside it.
  await page.goto("/login");
  await page.getByRole("link", { name: "Log in: Wallet" }).click();
  await expect(page.getByRole("heading", { name: "Unlock your wallet" })).toBeVisible();
  await page.goto("/login");
  await page.getByRole("link", { name: "Sign up: Wallet" }).click();
  await expect(page.getByRole("heading", { name: "Create your wallet" })).toBeVisible();
  const second = `${holderName(page)}-2`;
  await createWallet(page, second);
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();
  for (const name of [holderName(page), second]) {
    await page.getByLabel("Account menu").locator("visible=true").click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(`${PLATFORM}/`);
    await page.goto("/wallet");
    await logIn(page, name);
    await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();
  }
  await page.context().close();
});

test("TE-39 the college portal never opens by itself, and signing out is final", async ({ browser }) => {
  const page = await openPage(browser);
  const form = page.getByRole("button", { name: "Sign in" });
  await page.goto(`${ISSUER}/`);
  await expect(page).toHaveURL(`${ISSUER}/login`);
  await signIn(page, `${ISSUER}/login`, "college-admin@demo.proofpass", issuerPassword());
  const home = page.getByRole("link", { name: "+ Issue new" });
  await expect(home).toBeVisible();

  // With an open session the page says who is signed in and waits for a click.
  await page.goto(`${ISSUER}/login`);
  await expect(page.getByText("You are signed in as college-admin@demo.proofpass.")).toBeVisible();
  await expect(form).toBeVisible();
  await page.getByRole("link", { name: "Continue" }).click();
  await expect(home).toBeVisible();

  // When the server cannot be reached the person is told, because the session still exists.
  await page.route("**/api/v1/auth/logout", (r) => r.abort());
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Could not reach the server" })).toBeVisible();
  await page.unroute("**/api/v1/auth/logout");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(form).toBeVisible();
  for (const path of ["/login", "/", "/issue"]) {
    await page.goto(ISSUER + path);
    await expect(page).toHaveURL(`${ISSUER}/login`);
    await expect(form).toBeVisible();
    await expect(page.getByText("You are signed in as")).toHaveCount(0);
  }
  await page.context().close();
});
