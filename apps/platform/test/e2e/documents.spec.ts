/** TE-24 and TE-25: a checked Aadhaar QR code becomes a credential, a changed one does not. */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { BRIDGE, PLATFORM } from "./env";
import { createWallet, openInWallet, openPage, signInVerifier, unlock } from "./helpers";

test.describe.configure({ mode: "serial" });

const LABEL = "Document cryptographically authentic; holder biometric/OTP binding on roadmap";
const picture = (name: string) => `public/demo/${name}.png`;

let holder: Page;
let verifier: Page;
const consoleErrors: string[] = [];
const sent: { url: string; body: Buffer }[] = [];

test.beforeAll(async ({ browser }) => {
  holder = await openPage(browser, consoleErrors);
  verifier = await openPage(browser, consoleErrors);
  holder.on("request", (r) => {
    const body = r.postDataBuffer();
    if (body) sent.push({ url: r.url(), body });
  });
});
test.afterAll(async () => {
  for (const page of [holder, verifier]) await page.context().close();
});

async function check(name: string): Promise<void> {
  await holder.getByLabel("Picture of the QR code").setInputFiles(picture(name));
  const consent = holder.getByRole("checkbox");
  await expect(consent).not.toBeChecked();
  const button = holder.getByRole("button", { name: "Check document" });
  await expect(button).toBeDisabled();
  await consent.check();
  await button.click();
}

test("TE-25 a changed document and an unknown signer issue nothing", async () => {
  await holder.goto("/wallet/document");
  await expect(holder.getByRole("heading", { name: "Create your wallet" })).toBeVisible();
  await createWallet(holder);
  await expect(holder.getByRole("heading", { name: "Add a document" })).toBeVisible();
  await expect(holder.getByText("Verified issuer")).toBeVisible();

  await check("aadhaar-tampered");
  const red = holder.getByRole("alert").filter({ hasText: "Document check" });
  await expect(red).toContainText("This document was changed. Nothing was issued.");
  await expect(red.locator(".text-bad")).toBeVisible();
  await expect(holder.getByRole("button", { name: "Add to my wallet" })).toHaveCount(0);

  await holder.getByRole("button", { name: "Try another document" }).click();
  await check("aadhaar-stranger");
  const amber = holder.getByRole("alert").filter({ hasText: "Document check" });
  await expect(amber).toContainText("We couldn't verify a trusted signature. Nothing was issued.");
  await expect(amber.locator(".text-warn")).toBeVisible();

  await holder.getByRole("link", { name: "Back to wallet" }).click();
  await expect(holder.getByText("No credentials yet").first()).toBeVisible();
});

test("TE-24 a checked document is stored and shares only one age fact", async () => {
  await holder.getByRole("link", { name: "Add a document" }).click();
  sent.length = 0;
  await check("aadhaar-holder-one");
  await expect(holder.getByRole("heading", { name: "Signature verified" })).toBeVisible();
  await expect(holder.getByText("Demo Holder One")).toBeVisible();
  await expect(holder.getByText(LABEL)).toBeVisible();
  await holder.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  await expect(holder.getByText(LABEL)).toBeVisible();
  await expect(holder.getByText("Test document")).toBeVisible();

  // Only the bridge got the digits, and nobody got the picture.
  const image = readFileSync(picture("aadhaar-holder-one"));
  expect(sent.map((r) => r.url)).toEqual([
    `${BRIDGE}/api/v1/attest/nonce`,
    `${BRIDGE}/api/v1/attest/aadhaar-qr`,
  ]);
  for (const { body } of sent) {
    expect(body.includes(image.subarray(0, 8))).toBe(false);
    expect(body.includes(image.subarray(200, 232))).toBe(false);
    expect(body.includes(image.subarray(200, 230).toString("base64"))).toBe(false);
  }

  await holder.getByRole("heading", { name: "Verified ID (Aadhaar QR)" }).click();
  await expect(holder.getByText(LABEL)).toBeVisible();
  await expect(holder.getByText("Test document")).toBeVisible();
  // It is in the encrypted vault: a new page load needs the passphrase.
  await holder.reload();
  await unlock(holder);

  await signInVerifier(verifier);
  await verifier.goto("/verify");
  await verifier.getByRole("heading", { name: /21/ }).first().click();
  await verifier.getByRole("button", { name: "Create request" }).last().click();
  await expect(verifier.getByText("Waiting for a response…")).toBeVisible();
  const id = new URL(verifier.url()).pathname.split("/").pop()!;
  await holder.goto("/wallet");
  await unlock(holder);
  await openInWallet(holder, `${PLATFORM}/wallet/r/${id}`);
  await expect(holder.getByText("You will share 1 item: Over 21")).toBeVisible();
  await expect(holder.getByText(LABEL)).toBeVisible();
  await holder.getByRole("button", { name: "Approve and share" }).click();
  await expect(holder.getByRole("heading", { name: "Shared" })).toBeVisible();

  await expect(verifier.getByText("VERIFIED", { exact: true }).first()).toBeVisible();
  await expect(verifier.getByText(LABEL)).toBeVisible();
  await expect(verifier.getByText("Test document")).toBeVisible();
  await expect(verifier.getByText("Yes (21 or older)").first()).toBeVisible();
  for (const secret of ["Demo Holder One", "Maharashtra"])
    await expect(verifier.getByText(secret)).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});
