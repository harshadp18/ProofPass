/** TE-01, TE-06, TE-12, TE-15 and TE-17: the life of one wallet, from the first link to its loss. */
import { expect, test, type Page } from "@playwright/test";
import { PLATFORM } from "./env";
import {
  createInvite,
  createRequest,
  createWallet,
  holderName,
  openInWallet,
  openPage,
  revokeCredential,
  signInIssuer,
  signInVerifier,
  logIn,
  submitPassphrase,
  SYNC,
  type Invite,
} from "./helpers";

test.describe.configure({ mode: "serial" });

let holder: Page;
let issuer: Page;
let verifier: Page;
let invite: Invite;
const consoleErrors: string[] = [];

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  holder = await openPage(browser, consoleErrors);
  issuer = await openPage(browser, consoleErrors);
  verifier = await openPage(browser, consoleErrors);
  await Promise.all([signInIssuer(issuer), signInVerifier(verifier)]);
});
test.afterAll(async () => {
  for (const page of [holder, issuer, verifier]) await page?.context().close();
});

test("TE-17 an offer link without a wallet leads through the setup and back to the offer", async () => {
  invite = await createInvite(issuer, "003");
  await holder.goto(invite.link);
  await expect(holder).toHaveURL(/\/wallet\/setup/);
  await expect(holder.getByText("You're adding a credential from")).toContainText(
    "Demo College of Engineering",
  );
  await createWallet(holder);
  await expect(holder).toHaveURL(/\/wallet\/offer/);
  await holder.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  await expect(holder.getByText("Student enrolment").first()).toBeVisible();
});

test("TE-01 lock, wrong passphrase, unlock", async () => {
  await holder.getByLabel("Account menu").first().click();
  await holder.getByRole("button", { name: "Lock wallet" }).first().click();
  await expect(holder).toHaveURL(/\/wallet\/unlock/);
  await expect(holder.getByText("Student enrolment")).toHaveCount(0);

  await holder.getByLabel("Username").fill(holderName(holder));
  await holder.getByLabel("Passphrase", { exact: true }).fill("correct horse orbit lanterns");
  await holder.getByRole("button", { name: "Unlock" }).click();
  await expect(
    holder.getByText("Wrong passphrase, or the wallet data has been changed."),
  ).toBeVisible();
  if (SYNC) {
    // The server was asked too: the passphrase could have been changed elsewhere. The browser logs its 401.
    expect(consoleErrors).toEqual([expect.stringContaining("status of 401")]);
    consoleErrors.length = 0;
  }

  await submitPassphrase(holder);
  await expect(holder.getByText("Student enrolment").first()).toBeVisible();
});

test("TE-06 a declined request is INCOMPLETE for the verifier", async () => {
  await openInWallet(holder, await createRequest(verifier));
  const sent: string[] = [];
  holder.on("request", (r) => r.method() === "POST" && sent.push(new URL(r.url()).pathname));
  await holder.getByRole("button", { name: "Decline" }).click();
  await expect(holder.getByRole("heading", { name: "Declined" })).toBeVisible();
  await expect(verifier.getByText("INCOMPLETE", { exact: true }).first()).toBeVisible();
  expect(sent.some((p) => p.endsWith("/presentation"))).toBe(false);
  await holder.getByRole("button", { name: "Done" }).click();
});

test("TE-12 Activity shows what happened, without the values", async () => {
  await openInWallet(holder, await createRequest(verifier));
  await holder.getByRole("switch", { name: "Institution name" }).click();
  await holder.getByRole("button", { name: "Approve and share" }).click();
  await expect(holder.getByRole("heading", { name: "Shared" })).toBeVisible();
  await holder.getByRole("button", { name: "Done" }).click();

  await revokeCredential(issuer, invite.credentialId);
  await openInWallet(holder, await createRequest(verifier));
  await holder.getByRole("button", { name: "Approve and share" }).click();
  await expect(holder.getByRole("heading", { name: "Rejected" })).toBeVisible();
  await holder.getByRole("button", { name: "Done" }).click();

  await holder.getByRole("link", { name: "Activity" }).first().click();
  await holder.getByText("History", { exact: true }).click();
  const rows = holder.getByRole("table").getByRole("row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText(/rejected/i);
  await expect(rows.nth(2)).toContainText(/verified/i);
  await expect(rows.nth(2)).toContainText("Institution name");
  await expect(rows.nth(3)).toContainText(/declined/i);
  const text = await holder.getByRole("table").innerText();
  expect(text).not.toMatch(/Demo College|Demo Student|DEMO-003|2025-26|\btrue\b|\bYes\b/);
});

test("TE-15 a deleted database means a new wallet, and only a synced one can come back", async () => {
  // The site is closed first: an open page keeps the database in use.
  await holder.goto("about:blank");
  await holder.goto(`${PLATFORM}/offline`);
  await holder.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase("proofpass-wallet");
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error("blocked"));
      }),
  );
  await holder.goto("/wallet");
  await expect(holder).toHaveURL(/\/wallet\/setup/);
  if (SYNC) {
    // The encrypted copy on the server still has everything.
    await holder.getByRole("link", { name: "Log in" }).click();
    await logIn(holder);
    await expect(holder.getByText("Student enrolment").first()).toBeVisible();
  } else {
    await createWallet(holder);
    await expect(holder.getByText("No credentials yet").first()).toBeVisible();
  }
  expect(consoleErrors).toEqual([]);
});
