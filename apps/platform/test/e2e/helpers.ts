/** The steps that several E2E files share. */
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ISSUER, issuerPassword, PLATFORM, verifierPassword } from "./env";

export const PASSPHRASE = "correct horse orbit lantern";
/** Do wallets with a username have an encrypted copy on the server in this run (DV-80)? */
export const SYNC = process.env.E2E_WALLET_SYNC === "true";

const names = new WeakMap<BrowserContext, string>();
/** Every browser context is another person, so no test meets the wallet of another one on the server. */
export function holderName(page: Page): string {
  const context = page.context();
  if (!names.has(context)) names.set(context, `alex-${crypto.randomUUID().slice(0, 8)}`);
  return names.get(context)!;
}

/** One context per person: cookies on localhost do not depend on the port. */
export async function openPage(browser: Browser, consoleErrors: string[] = []): Promise<Page> {
  const context = await browser.newContext({ baseURL: PLATFORM });
  const page = await context.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => consoleErrors.push(e.message));
  return page;
}

/** WebKit reports a page as loaded before React runs in it. What is typed until then is lost. */
async function formReady(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const inputs = [...document.querySelectorAll("form input")];
    return inputs.length > 0 && inputs.every((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")));
  });
}
export async function signIn(page: Page, url: string, email: string, password: string): Promise<void> {
  await page.goto(url);
  await formReady(page);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}
export async function signInIssuer(issuer: Page): Promise<void> {
  await signIn(issuer, `${ISSUER}/login`, "college-admin@demo.proofpass", issuerPassword());
  await expect(issuer.getByRole("link", { name: "+ Issue new" })).toBeVisible();
}
export async function signInVerifier(verifier: Page): Promise<void> {
  await signIn(verifier, "/verify/login", "recruiter@demo.proofpass", verifierPassword());
  await expect(verifier).toHaveURL(`${PLATFORM}/verify`);
}

export type Invite = { link: string; credentialId: string };

/** Student enrolment for a demo member. */
export async function createInvite(issuer: Page, member: string): Promise<Invite> {
  await issuer.goto(ISSUER);
  await issuer.getByRole("link", { name: "+ Issue new" }).click();
  await issuer.getByRole("searchbox").fill(`DEMO-${member}`);
  await issuer.getByRole("radio", { name: new RegExp(`Demo Student ${member}`) }).check();
  await issuer.getByRole("radio", { name: /Student enrolment/ }).check();
  const created = issuer.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/offers",
  );
  await issuer.getByRole("button", { name: "Create invite link" }).click();
  const { credentialId } = (await (await created).json()) as { credentialId: string };
  const link = await issuer.getByLabel("Invite link", { exact: true }).last().inputValue();
  return { link, credentialId };
}

/** Opens exactly this credential: test files that run in parallel issue to the same members. */
export async function openCredential(issuer: Page, credentialId: string): Promise<void> {
  await issuer.getByRole("link", { name: "Credentials", exact: true }).click();
  await issuer.locator(`a[href="/credentials/${credentialId}"]`).first().click();
}
export async function revokeCredential(issuer: Page, credentialId: string): Promise<void> {
  await openCredential(issuer, credentialId);
  await issuer.getByRole("button", { name: "Revoke", exact: true }).click();
  await issuer.getByLabel("Type REVOKE to confirm").fill("REVOKE");
  await issuer.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click();
  await expect(issuer.getByText("REVOKED", { exact: true })).toBeVisible();
}

/** Fills the wallet setup form that is on the screen. */
export async function createWallet(holder: Page, username = holderName(holder)): Promise<void> {
  await holder.getByLabel("Username").waitFor();
  await formReady(holder);
  await holder.getByLabel("Username").fill(username);
  await holder.getByLabel("Passphrase", { exact: true }).fill(PASSPHRASE);
  await holder.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await holder.getByRole("button", { name: "Create wallet" }).click();
}

/** Creates a `student-discount` request and returns its wallet link. */
export async function createRequest(verifier: Page): Promise<string> {
  await verifier.goto("/verify");
  await verifier.getByRole("heading", { name: "Student discount eligibility" }).click();
  await verifier.getByRole("button", { name: "Institution name" }).first().click();
  await verifier.getByRole("button", { name: "Create request" }).last().click();
  await expect(verifier.getByText("Waiting for a response…")).toBeVisible();
  const id = new URL(verifier.url()).pathname.split("/").pop()!;
  return `${PLATFORM}/wallet/r/${id}`;
}

/** Asks for one fact, without a wallet email, and returns the wallet link. */
export async function askFor(verifier: Page, policy: RegExp): Promise<string> {
  await verifier.goto("/verify");
  await verifier.getByRole("heading", { name: policy }).first().click();
  await verifier.getByRole("button", { name: "Create request" }).last().click();
  await expect(verifier.getByText("Waiting for a response…")).toBeVisible();
  return `${PLATFORM}/wallet/r/${new URL(verifier.url()).pathname.split("/").pop()!}`;
}

export async function pasteLink(holder: Page, link: string): Promise<void> {
  await holder.getByRole("link", { name: "Scan" }).first().click();
  await holder.getByText("Paste link").click();
  await holder.getByLabel("Paste the link").fill(link);
  await holder.getByRole("button", { name: "Open", exact: true }).click();
}
export async function openInWallet(holder: Page, link: string): Promise<void> {
  await pasteLink(holder, link);
  await expect(holder.getByRole("heading", { name: "Verification request" })).toBeVisible();
}

export async function submitPassphrase(page: Page): Promise<void> {
  await page.getByLabel("Username").waitFor();
  await formReady(page);
  await page.getByLabel("Username").fill(holderName(page));
  await page.getByLabel("Passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByRole("button", { name: "Unlock" }).click();
}
/** After "Sign out" the wallet pages show the one login form for every account. */
export async function logIn(page: Page, username = holderName(page), passphrase = PASSPHRASE): Promise<void> {
  await expect(page.getByRole("heading", { name: "Log in to your wallet" })).toBeVisible();
  await formReady(page);
  await page.getByLabel("Username or wallet email").fill(username);
  await page.getByLabel("Passphrase", { exact: true }).fill(passphrase);
  await page.getByRole("button", { name: "Log in" }).click();
}
/** The wallet stays on the device, and the next person gets an empty login form. */
export async function signOutOfWallet(page: Page): Promise<void> {
  await page.getByLabel("Account menu").locator("visible=true").click();
  await page.getByRole("button", { name: "Sign out" }).locator("visible=true").click();
  await expect(page).toHaveURL(`${PLATFORM}/`);
}
/** Adds the signed demo marksheet to the open wallet. */
export async function addMarksheet(page: Page): Promise<void> {
  await page.goto("/wallet/document");
  await unlock(page);
  await page.getByRole("tab", { name: "Marksheet" }).click();
  await page.getByLabel("Signed PDF").setInputFiles("public/demo/marksheet-good.pdf");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Check document" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Yes, it is mine" }).click();
  await expect(page.getByRole("heading", { name: "Signature verified" })).toBeVisible();
  await page.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(page).toHaveURL(`${PLATFORM}/wallet`);
  await expect(credential(page, "Marksheet")).toBeVisible();
}
/** A credential in the list of the wallet. */
export const credential = (page: Page, name: "Marksheet" | "Student enrolment") =>
  page.getByRole("heading", { name, exact: true }).first();
/** For a tab that must be locked, whatever happened before: only then the passphrase is needed. */
export async function lockWallet(page: Page): Promise<void> {
  await page.getByLabel("Account menu").locator("visible=true").click();
  await page.getByRole("button", { name: "Lock wallet" }).locator("visible=true").click();
  await expect(page.getByRole("heading", { name: "Unlock your wallet" })).toBeVisible();
}
/** After a page load the wallet may be open (DV-81) or locked. Afterwards it is open. */
export async function unlock(page: Page): Promise<void> {
  // While the wallet is being opened no page has a heading.
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  if (await page.getByRole("heading", { name: "Unlock your wallet" }).isVisible()) await submitPassphrase(page);
  await expect(page.getByRole("button", { name: "Unlock" })).toHaveCount(0);
}

/** The holder adds a student enrolment of a demo member; the first one also creates the wallet. */
export async function receiveCredential(
  holder: Page,
  issuer: Page,
  member: string,
): Promise<Invite> {
  const invite = await createInvite(issuer, member);
  await holder.goto(invite.link);
  const isNew = holder.getByRole("heading", { name: "Create your wallet" });
  await expect(holder.getByRole("heading", { level: 1 }).first()).toBeVisible();
  if (await isNew.isVisible()) await createWallet(holder);
  else await unlock(holder);
  await holder.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  return invite;
}
