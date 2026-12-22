/** TE-02 to TE-05: issue, share, replay and revoke. The tests share one wallet and run in order. */
import { expect, test, type Page } from "@playwright/test";
import { PLATFORM } from "./env";
import {
  createInvite,
  createRequest,
  createWallet,
  openInWallet,
  openPage,
  revokeCredential,
  signInIssuer,
  signInVerifier,
  type Invite,
} from "./helpers";

test.describe.configure({ mode: "serial" });

let holder: Page;
let issuer: Page;
let verifier: Page;
let invite: Invite;
let presentation: { url: string; body: string };
const consoleErrors: string[] = [];

test.beforeAll(async ({ browser }) => {
  holder = await openPage(browser, consoleErrors);
  issuer = await openPage(browser, consoleErrors);
  verifier = await openPage(browser, consoleErrors);
});

test.afterAll(async () => {
  for (const page of [holder, issuer, verifier]) await page.context().close();
});

test("TE-02 the college issues an invite link and the holder adds the credential", async () => {
  await signInIssuer(issuer);
  invite = await createInvite(issuer, "001");
  expect(invite.link.startsWith(`${PLATFORM}/wallet/offer#`)).toBe(true);
  await expect(issuer.getByText("Waiting to be claimed")).toBeVisible();

  await holder.goto(invite.link);
  await expect(holder.getByRole("heading", { name: "Create your wallet" })).toBeVisible();
  expect(holder.url()).not.toContain("#");
  await createWallet(holder);
  await expect(holder.getByText("Verified issuer")).toBeVisible();
  await holder.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  await expect(holder.getByText("Student enrolment").first()).toBeVisible();
  await expect(issuer.getByText("Added to wallet")).toBeVisible();
});

test("TE-03 the holder shares only what is required and the verifier sees VERIFIED", async () => {
  await signInVerifier(verifier);
  await openInWallet(holder, await createRequest(verifier));

  const optional = holder.getByRole("switch", { name: "Institution name" });
  await expect(optional).toHaveAttribute("aria-checked", "false");
  const sent = holder.waitForRequest((r) => r.url().endsWith("/presentation"));
  await holder.getByRole("button", { name: "Approve and share" }).click();
  const request = await sent;
  presentation = { url: request.url(), body: request.postData()! };
  await expect(holder.getByRole("heading", { name: "Shared" })).toBeVisible();

  await expect(verifier.getByText("VERIFIED", { exact: true }).first()).toBeVisible();
  const row = verifier.locator("dl > div, li").filter({ hasText: "Institution name" }).first();
  await expect(row).toContainText("Not shared");
});

test("TE-04 the same proof is refused the second time", async () => {
  const again = await holder.context().request.post(presentation.url, {
    headers: { "content-type": "application/json", origin: PLATFORM },
    data: presentation.body,
  });
  expect(again.status()).toBe(409);
  expect(((await again.json()) as { error: { code: string } }).error.code).toBe(
    "REQUEST_ALREADY_USED",
  );
});

test("TE-05 after a revocation a new request is rejected", async () => {
  await revokeCredential(issuer, invite.credentialId);

  await holder.getByRole("button", { name: "Done" }).click();
  await openInWallet(holder, await createRequest(verifier));
  await holder.getByRole("button", { name: "Approve and share" }).click();
  await expect(holder.getByRole("heading", { name: "Rejected" })).toBeVisible();
  await expect(verifier.getByText("REJECTED", { exact: true }).first()).toBeVisible();
  await expect(verifier.getByText(/revoked/i).first()).toBeVisible();
});

test("no console errors on the pages of these flows", () => {
  expect(consoleErrors).toEqual([]);
});
