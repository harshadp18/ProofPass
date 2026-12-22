/** TE-02 to TE-05: issue, share, replay and revoke. The tests share one wallet and run in order. */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { ISSUER, issuerPassword, PLATFORM, verifierPassword } from "./env";

test.describe.configure({ mode: "serial" });

const PASSPHRASE = "correct horse orbit lantern";
let holder: Page;
let issuer: Page;
let verifier: Page;
let inviteLink: string;
let presentation: { url: string; body: string };
const consoleErrors: string[] = [];

/** One context per person: cookies on localhost do not depend on the port. */
async function openPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: PLATFORM });
  const page = await context.newPage();
  page.on("console", (m) => {
    // `next dev` uses eval, which the report-only CSP reports.
    if (m.type() === "error" && !/report.only/i.test(m.text())) consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => consoleErrors.push(e.message));
  return page;
}

async function signIn(page: Page, url: string, email: string, password: string): Promise<void> {
  await page.goto(url);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Creates a `student-discount` request and returns its wallet link. */
async function createRequest(): Promise<string> {
  await verifier.goto("/verify");
  await verifier.getByRole("heading", { name: "Student discount eligibility" }).click();
  await verifier.getByRole("button", { name: "Institution name" }).first().click();
  await verifier.getByRole("button", { name: "Create request" }).last().click();
  await expect(verifier.getByText("Waiting for a response…")).toBeVisible();
  const id = new URL(verifier.url()).pathname.split("/").pop()!;
  return `${PLATFORM}/wallet/r/${id}`;
}

async function openInWallet(link: string): Promise<void> {
  await holder.getByRole("link", { name: "Scan" }).first().click();
  await holder.getByText("Paste link").click();
  await holder.getByLabel("Paste the link").fill(link);
  await holder.getByRole("button", { name: "Open", exact: true }).click();
  await expect(holder.getByRole("heading", { name: "Verification request" })).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  holder = await openPage(browser);
  issuer = await openPage(browser);
  verifier = await openPage(browser);
});

test.afterAll(async () => {
  for (const page of [holder, issuer, verifier]) await page.context().close();
});

test("TE-02 the college issues an invite link and the holder adds the credential", async () => {
  await signIn(issuer, `${ISSUER}/login`, "college-admin@demo.proofpass", issuerPassword());
  await issuer.getByRole("link", { name: "+ Issue new" }).click();
  await issuer.getByRole("searchbox").fill("DEMO-001");
  await issuer.getByRole("radio", { name: /Demo Student 001/ }).check();
  await issuer.getByRole("radio", { name: /Student enrolment/ }).check();
  await issuer.getByRole("button", { name: "Create invite link" }).click();
  inviteLink = await issuer.getByLabel("Invite link", { exact: true }).last().inputValue();
  expect(inviteLink.startsWith(`${PLATFORM}/wallet/offer#`)).toBe(true);
  await expect(issuer.getByText("Waiting to be claimed")).toBeVisible();

  await holder.goto(inviteLink);
  await expect(holder.getByRole("heading", { name: "Create your wallet" })).toBeVisible();
  expect(holder.url()).not.toContain("#");
  await holder.getByLabel("Username").fill("alex");
  await holder.getByLabel("Passphrase", { exact: true }).fill(PASSPHRASE);
  await holder.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await holder.getByRole("button", { name: "Create wallet" }).click();
  await expect(holder.getByText("Verified issuer")).toBeVisible();
  await holder.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  await expect(holder.getByText("Student enrolment").first()).toBeVisible();
  await expect(issuer.getByText("Added to wallet")).toBeVisible();
});

test("TE-03 the holder shares only what is required and the verifier sees VERIFIED", async () => {
  await signIn(verifier, "/verify/login", "recruiter@demo.proofpass", verifierPassword());
  await expect(verifier).toHaveURL(`${PLATFORM}/verify`);
  await openInWallet(await createRequest());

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
  await issuer.getByRole("link", { name: "Credentials", exact: true }).click();
  await issuer.getByRole("link", { name: /Demo Student 001/ }).first().click();
  await issuer.getByRole("button", { name: "Revoke", exact: true }).click();
  await issuer.getByLabel("Type REVOKE to confirm").fill("REVOKE");
  await issuer.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click();
  await expect(issuer.getByText("REVOKED", { exact: true })).toBeVisible();

  await holder.getByRole("button", { name: "Done" }).click();
  await openInWallet(await createRequest());
  await holder.getByRole("button", { name: "Approve and share" }).click();
  await expect(holder.getByRole("heading", { name: "Rejected" })).toBeVisible();
  await expect(verifier.getByText("REJECTED", { exact: true }).first()).toBeVisible();
  await expect(verifier.getByText(/revoked/i).first()).toBeVisible();
});

test("no console errors on the pages of these flows", () => {
  expect(consoleErrors).toEqual([]);
});
