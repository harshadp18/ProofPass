/**
 * The M1 flow with a screenshot of every page at both sizes (BUILD_PLAN §3.5). It uses the E2E
 * servers, so nothing reaches the demo database. It runs only when a folder is given:
 *
 *   $env:UI_SHOTS = "../../.ui-baseline/live"; pnpm --filter @proofpass/platform e2e ui-shots
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ISSUER as I, issuerPassword, PLATFORM as P, verifierPassword } from "./env";
import { openPage, PASSPHRASE as PASS } from "./helpers";

const out = resolve(process.env.UI_SHOTS ?? "test-results/ui-shots");

async function shot(page: Page, name: string): Promise<void> {
  for (const [label, width, height] of [
    ["mobile", 390, 844],
    ["desktop", 1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/${name}-${label}.png`, fullPage: true });
  }
}
async function signIn(page: Page, url: string, email: string, password: string, done: string) {
  await page.goto(url);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("heading", { name: done, exact: true }).waitFor();
}

test("screenshots of every page of the M1 flow", async ({ browser }) => {
  test.skip(!process.env.UI_SHOTS, "UI_SHOTS is not set");
  test.setTimeout(300_000);
  mkdirSync(out, { recursive: true });
  const problems: string[] = [];
  const open = () => openPage(browser, problems);
  const [holder, issuer, verifier, admin] = await Promise.all([open(), open(), open(), open()]);

  const signedOut = async () => {
    for (const [name, url] of [
      ["landing", `${P}/`],
      ["offline", `${P}/offline`],
      ["verify-login", `${P}/verify/login`],
      ["admin-login", `${P}/admin/login`],
      ["verify-signup", `${P}/verify/signup`],
      ["issuer-paper", `${I}/d/none`],
      ["issuer-login", `${I}/login`],
    ] as const) {
      await admin.goto(url, { waitUntil: "load" });
      await shot(admin, name);
    }
    const password = verifierPassword();
    await signIn(admin, `${P}/admin/login`, "admin@demo.proofpass", password, "Approvals");
    await shot(admin, "admin");
    await admin.getByRole("link", { name: "+ Register issuer" }).click();
    // Only the preview: registering would send a transaction.
    await admin.getByLabel("Issuer origin").fill(I);
    await admin.getByRole("button", { name: "Fetch metadata" }).click();
    await admin.getByText(/Metadata found/).waitFor();
    await shot(admin, "admin-issuer-new");
  };

  const flow = async () => {
    await signIn(
      issuer,
      `${I}/login`,
      "college-admin@demo.proofpass",
      issuerPassword(),
      "Credentials",
    );
    await issuer.getByRole("link", { name: "+ Issue new" }).click();
    await issuer.getByRole("radio", { name: /Demo Student 001/ }).check();
    await shot(issuer, "issuer-issue");
    await issuer.getByRole("button", { name: "Create invite link" }).click();
    const link = await issuer.getByLabel("Invite link", { exact: true }).last().inputValue();

    await holder.goto(link);
    await holder.getByRole("heading", { name: "Create your wallet" }).waitFor();
    await shot(holder, "wallet-setup");
    await holder.getByLabel("Username").fill("alex");
    await holder.getByLabel("Passphrase", { exact: true }).fill(PASS);
    await holder.getByLabel("Repeat passphrase").fill(PASS);
    await holder.getByRole("button", { name: "Create wallet" }).click();
    await holder.getByText("Verified issuer").waitFor();
    await shot(holder, "wallet-offer");
    await holder.getByRole("button", { name: "Add to my wallet" }).click();
    await holder.getByRole("heading", { name: "My credentials" }).waitFor();
    await shot(holder, "wallet-home");
    await issuer.getByText("Added to wallet").waitFor();
    await shot(issuer, "issuer-issued");

    const password = verifierPassword();
    await signIn(
      verifier,
      `${P}/verify/login`,
      "recruiter@demo.proofpass",
      password,
      "New verification request",
    );
    await shot(verifier, "verify-new");
    const ask = async () => {
      await verifier.getByRole("heading", { name: "Student discount eligibility" }).click();
      await verifier.getByRole("button", { name: "Institution name" }).first().click();
      await verifier.getByRole("button", { name: "Create request" }).last().click();
      await verifier.getByText("Waiting for a response…").waitFor();
      return `${P}/wallet/r/${new URL(verifier.url()).pathname.split("/").pop()}`;
    };
    const scan = async (request: string) => {
      await holder.getByRole("link", { name: "Scan" }).first().click();
      await holder.getByText("Paste link").click();
      await holder.getByLabel("Paste the link").fill(request);
      await holder.getByRole("button", { name: "Open", exact: true }).click();
      await holder.getByRole("button", { name: "Approve and share" }).waitFor();
    };
    const first = await ask();
    await shot(verifier, "verify-request");
    await scan(first);
    await shot(holder, "wallet-consent");
    const sent = holder.waitForRequest((r) => r.url().endsWith("/presentation"));
    await holder.getByRole("button", { name: "Approve and share" }).click();
    const proof = await sent;
    await holder.getByRole("heading", { name: "Shared" }).waitFor();
    await verifier.getByText("VERIFIED", { exact: true }).first().waitFor();
    await shot(holder, "wallet-result");
    await shot(verifier, "verify-result");

    const replay = await holder.context().request.post(proof.url(), {
      headers: { "content-type": "application/json", origin: P },
      data: proof.postData()!,
    });
    const { error } = (await replay.json()) as { error?: { code: string } };
    if (error?.code !== "REQUEST_ALREADY_USED") throw new Error(`Replay: ${replay.status()}`);

    await issuer.getByRole("link", { name: "Credentials", exact: true }).click();
    await issuer.getByRole("heading", { name: "Credentials", exact: true }).waitFor();
    await issuer
      .getByRole("link", { name: /Demo Student 001/ })
      .first()
      .waitFor();
    await shot(issuer, "issuer-home");
    await issuer
      .getByRole("link", { name: /Demo Student 001/ })
      .first()
      .click();
    const button = (name: string) => issuer.getByRole("button", { name, exact: true });
    await button("Suspend").click();
    await button("Reinstate").click();
    await button("Suspend").waitFor();
    await shot(issuer, "issuer-credential");
    await button("Revoke").click();
    await issuer.getByLabel("Type REVOKE to confirm").fill("REVOKE");
    await issuer.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click();
    await issuer.getByText("REVOKED", { exact: true }).waitFor();

    await holder.getByRole("button", { name: "Done" }).click();
    await verifier
      .getByRole("link", { name: /New request/ })
      .first()
      .click();
    await scan(await ask());
    await holder.getByRole("button", { name: "Approve and share" }).click();
    await verifier.getByText("REJECTED", { exact: true }).first().waitFor();
    await verifier
      .getByText(/revoked/i)
      .first()
      .waitFor();
    await shot(verifier, "verify-rejected");

    await holder.getByRole("button", { name: "Done" }).click();
    await holder.getByRole("link", { name: "Activity" }).first().click();
    await holder.getByRole("heading", { name: "Activity" }).first().waitFor();
    await shot(holder, "wallet-activity");
    await holder.getByRole("link", { name: "Scan" }).first().click();
    await shot(holder, "wallet-scan");
    await holder.goto(`${P}/wallet`);
    await holder.getByRole("button", { name: "Unlock", exact: true }).waitFor();
    await shot(holder, "wallet-unlock");
    const unlock = async () => {
      await holder.getByLabel("Passphrase", { exact: true }).fill(PASS);
      await holder.getByRole("button", { name: "Unlock", exact: true }).click();
    };
    await unlock();
    await holder
      .getByRole("link", { name: /Student enrolment/ })
      .first()
      .click();
    await holder.waitForURL("**/wallet/credentials/**");
    await shot(holder, "wallet-credential");
    await holder.goto(`${P}/wallet/settings`);
    await unlock();
    await holder.getByRole("heading", { name: "Settings" }).first().waitFor();
    await shot(holder, "wallet-settings");
  };

  await Promise.all([signedOut(), flow()]);
  expect(problems).toEqual([]);
});
