/**
 * TE-22 and TE-23: the built extension in Chromium, on a page with the gate markup of unsobered.com.
 * The page is served by the test under the real address; the live site is not contacted.
 */
import { resolve } from "node:path";
import { chromium, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { EXTENSION_DIR, PLATFORM } from "./env";
import { openPage, receiveCredential, revokeCredential, signInIssuer, unlock } from "./helpers";

test.describe.configure({ mode: "serial" });

const SITE = "https://unsobered.com/";
const GATE = `<!doctype html><title>Drinks magazine</title><main>Articles</main>
<div id="gate"><section><h2>Are you of legal  drinking age?</h2><p>
<button id="yes">Yes</button> <button id="no">No</button></p></section></div>
<script>document.getElementById("yes").onclick = () => {
  document.getElementById("gate").remove(); document.title = "Open"; };</script>`;

let context: BrowserContext;
let issuer: Page;
let site: Page;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  const dir = resolve(EXTENSION_DIR);
  context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    baseURL: PLATFORM,
    viewport: { width: 1440, height: 900 },
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`],
  });
  context.setDefaultTimeout(20_000);
  await context.route(`${SITE}**`, (route) =>
    route.fulfill({ contentType: "text/html", body: GATE }),
  );
  issuer = await openPage(browser);
  await signInIssuer(issuer);
  site = await context.newPage();
  await context.pages()[0]!.close();
  await receiveCredential(site, issuer, "001");
});
test.afterAll(async () => {
  await context?.close();
  await issuer?.context().close();
});

const verifyButton = () => site.getByRole("button", { name: "Verify with ProofPass (21+)" });

/** Clicks the extension's button and returns the wallet tab, unlocked, at the consent screen. */
async function openWallet(): Promise<Page> {
  const opened = context.waitForEvent("page");
  await verifyButton().click();
  const wallet = await opened;
  await unlock(wallet);
  await expect(wallet.getByText("ProofPass Extension, for use on unsobered.com")).toBeVisible();
  return wallet;
}
async function expectDenied(wallet: Page, text: string): Promise<void> {
  await expect(site.getByRole("alert")).toHaveText(text);
  await expect(site.getByRole("button", { name: "Yes" })).toBeDisabled();
  await expect.poll(() => wallet.isClosed()).toBe(true);
  await expect(verifyButton()).toBeEnabled();
}
const windowCount = () =>
  context.serviceWorkers()[0]!.evaluate(async () => {
    const { chrome } = globalThis as unknown as {
      chrome: { windows: { getAll(): Promise<object[]> } };
    };
    return (await chrome.windows.getAll()).length;
  });

test("TE-22 the proof clears the gate through the site's own Yes button", async () => {
  await site.goto(SITE);
  await expect(verifyButton()).toBeVisible();
  // "Yes" alone does not open the gate, also when the site enables or redraws it.
  const yes = site.getByRole("button", { name: "Yes" });
  await expect(yes).toBeDisabled();
  await yes.click({ force: true });
  await site.evaluate(() => document.getElementById("yes")!.removeAttribute("disabled"));
  await expect(yes).toBeDisabled();
  await site.evaluate(() => {
    const old = document.getElementById("yes")!;
    const fresh = old.cloneNode(true) as HTMLButtonElement;
    fresh.disabled = false;
    fresh.onclick = old.onclick;
    old.replaceWith(fresh);
  });
  await expect(yes).toBeDisabled();
  await expect(site).toHaveTitle("Drinks magazine");
  // A script of the page cannot start a flow.
  await site.evaluate(() =>
    document.querySelector("proofpass-gate")!.shadowRoot!.querySelector("button")!.click(),
  );
  await site.waitForTimeout(500);
  expect(context.pages()).toHaveLength(1);

  const wallet = await openWallet();
  expect(await windowCount()).toBe(1);
  await expect(
    wallet.getByText("unsobered.com did not ask for this proof and does not receive it."),
  ).toBeVisible();
  await expect(wallet.getByText("Verified domain")).toHaveCount(0);
  await expect(wallet.getByText("You will share 1 item: Over 21")).toBeVisible();
  await wallet.getByRole("button", { name: "Approve and share" }).click();

  await expect(site).toHaveTitle("Open");
  await expect(site.getByRole("button", { name: "Yes" })).toHaveCount(0);
  await expect(site.getByRole("status")).toContainText("ProofPass checked: Over 21 ✓.");
  await expect.poll(() => context.pages().length).toBe(1);
  expect(await site.evaluate(() => document.visibilityState)).toBe("visible");
  expect(await windowCount()).toBe(1);
});

test("TE-35 strict mode refuses a demo credential", async () => {
  const popup = await context.newPage();
  const id = new URL(context.serviceWorkers()[0]!.url()).host;
  await popup.goto(`chrome-extension://${id}/popup.html`);
  const strict = popup.getByRole("checkbox", { name: /Strict mode/ });
  await expect(popup.getByRole("status")).toContainText("Demo mode is on");
  await strict.check();
  await expect(popup.getByRole("status")).toHaveText("Strict mode is on.");

  await site.goto(SITE);
  await site.bringToFront();
  const wallet = await openWallet();
  await wallet.getByRole("button", { name: "Approve and share" }).click();
  await expectDenied(
    wallet,
    "Strict mode is on. Only a genuine Aadhaar document with a UIDAI signature opens this gate.",
  );
  await popup.reload();
  await expect(strict).toBeChecked();
  await strict.uncheck();
  await expect(popup.getByRole("status")).toContainText("Demo mode is on");
  await popup.close();
});

test("TE-23 the gate stays closed without a proof of over 21", async () => {
  test.setTimeout(180_000);
  // The newest credential is offered first: this holder is 19.
  const other = await context.newPage();
  const { credentialId } = await receiveCredential(other, issuer, "002");
  await other.close();

  await site.goto(SITE);
  let wallet = await openWallet();
  await wallet.getByRole("button", { name: "Approve and share" }).click();
  await expectDenied(wallet, "Your credential says Over 21: No. The gate was left closed.");

  wallet = await openWallet();
  await wallet.getByRole("button", { name: "Decline" }).click();
  await expectDenied(wallet, "You declined. Nothing was shared.");

  wallet = await openWallet();
  await wallet.close();
  await expectDenied(wallet, "Verification cancelled");

  await revokeCredential(issuer, credentialId);
  wallet = await openWallet();
  await wallet.getByRole("button", { name: "Approve and share" }).click();
  await expectDenied(wallet, "The issuer has revoked this credential.");
});
