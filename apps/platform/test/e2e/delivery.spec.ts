/** TE-32 to TE-34: offers and requests arrive in the wallet of a demo student without a link. */
import { expect, test, type Page } from "@playwright/test";
import { ISSUER, PLATFORM, studentPassword } from "./env";
import { createInvite, openPage, signInIssuer, signInVerifier } from "./helpers";

test.describe.configure({ mode: "serial" });

const EMAIL = "student003@demo.proofpass";
let holder: Page;
let issuer: Page;
let verifier: Page;
const consoleErrors: string[] = [];

test.beforeAll(async ({ browser }) => {
  holder = await openPage(browser, consoleErrors);
  issuer = await openPage(browser);
  verifier = await openPage(browser);
});
test.afterAll(async () => {
  for (const page of [holder, issuer, verifier]) await page.context().close();
});

const badge = () => holder.getByRole("link", { name: "Activity 1" });

test("TE-32 a credential from the college arrives in the student's wallet", async () => {
  const sent: string[] = [];
  holder.on("request", (r) => sent.push(`${r.url()} ${JSON.stringify(r.headers())} ${r.postData()}`));
  await holder.goto("/wallet/setup");
  await holder.getByLabel("Username").fill(EMAIL);
  await holder.getByLabel("Passphrase", { exact: true }).fill("not the right passphrase");
  await holder.getByRole("button", { name: "Create wallet" }).click();
  await expect(holder.getByText("The wallet email or the passphrase is not right.")).toBeVisible();
  consoleErrors.length = 0; // The browser logs the 401.
  await holder.getByLabel("Passphrase", { exact: true }).fill(studentPassword());
  await holder.getByRole("button", { name: "Create wallet" }).click();
  await expect(holder.getByRole("heading", { name: "My credentials" })).toBeVisible();

  await signInIssuer(issuer);
  await createInvite(issuer, "003");
  await expect(issuer.getByText("It is in the Activity of this person's wallet now.")).toBeVisible();

  await expect(badge()).toBeVisible();
  await badge().click();
  await holder.getByRole("link", { name: "Add to my wallet" }).click();
  await holder.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  await expect(holder.getByText("Student enrolment").first()).toBeVisible();
  await expect(issuer.getByText("Added to wallet")).toBeVisible();
  await expect(badge()).toHaveCount(0);
  // The password never left the browser.
  expect(sent.filter((r) => r.includes(studentPassword()))).toEqual([]);
});

async function sendRequest(): Promise<void> {
  await verifier.goto("/verify");
  await verifier.getByRole("heading", { name: "Student discount eligibility" }).click();
  await verifier.getByLabel("Wallet email (optional)").fill(EMAIL);
  await verifier.getByRole("button", { name: "Create request" }).last().click();
  await expect(verifier.getByText("Waiting for a response…")).toBeVisible();
  await expect(verifier.getByRole("link", { name: /wallet/i })).toHaveCount(0);
}

test("TE-33 a request arrives in Activity, survives leaving, and is answered there", async () => {
  test.setTimeout(150_000);
  await signInVerifier(verifier);
  await sendRequest();
  await expect(badge()).toBeVisible();
  await badge().click();
  await expect(holder.getByText("Acme Internships")).toBeVisible();
  await expect(holder.getByText("Expires in")).toBeVisible();

  // The arrow, the button and the menu only leave the page.
  const review = holder.getByRole("link", { name: "Review" });
  for (const name of ["Back", "Back to Wallet"]) {
    await review.click();
    await expect(holder.getByRole("heading", { name: "Verification request" })).toBeVisible();
    await holder.getByRole("link", { name, exact: true }).click();
    await expect(holder.getByRole("heading", { name: "My credentials" })).toBeVisible();
    await badge().click();
  }
  await expect(verifier.getByText("Waiting for a response…")).toBeVisible();

  await review.click();
  await holder.getByRole("button", { name: "Approve and share" }).click();
  await expect(holder.getByRole("heading", { name: "Shared" })).toBeVisible();
  await expect(verifier.getByText("VERIFIED", { exact: true }).first()).toBeVisible();
  await holder.getByRole("button", { name: "Done" }).click();
  await expect(badge()).toHaveCount(0);

  // Only the button declines.
  await sendRequest();
  await badge().click();
  await review.click();
  await holder.getByRole("button", { name: "Decline" }).click();
  await expect(holder.getByRole("heading", { name: "Declined" })).toBeVisible();
  await expect(verifier.getByText("The person did not share the required information.")).toBeVisible();
  await holder.getByRole("button", { name: "Done" }).click();
  await expect(holder.getByRole("heading", { name: "My credentials" })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test("TE-34 the brand opens the home of the portal, and the platform when signed out", async () => {
  await holder.goto("/wallet/unlock");
  await holder.getByRole("link", { name: "ProofPass", exact: true }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/`);

  await verifier.goto("/verify/api-keys");
  await verifier.getByRole("link", { name: "ProofPass Verify" }).click();
  await expect(verifier).toHaveURL(`${PLATFORM}/verify`);

  await issuer.goto(`${ISSUER}/issue`);
  await issuer.getByRole("link", { name: /ProofPass Issuer/ }).click();
  await expect(issuer).toHaveURL(`${ISSUER}/`);
  await issuer.getByRole("button", { name: "Sign out" }).click();
  await expect(issuer).toHaveURL(/\/login/);
  await issuer.getByRole("link", { name: "ProofPass Issuer" }).click();
  await expect(issuer).toHaveURL(`${PLATFORM}/`);
});
