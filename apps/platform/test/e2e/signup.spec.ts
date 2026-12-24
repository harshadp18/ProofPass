/** TE-40 and TE-41: new accounts. Not for the live site, because the accounts would stay there. */
import { expect, test } from "@playwright/test";
import { accessCode, BRIDGE, ISSUER, PLATFORM } from "./env";
import { openPage } from "./helpers";

const PASSWORD = "a long and unusual phrase";
const unique = () => crypto.randomUUID().slice(0, 8);

test("TE-40 an organisation signs up, a new admin approves it", async ({ browser }) => {
  const [verifier, admin] = [await openPage(browser), await openPage(browser)];
  const id = unique();
  const signUp = async (domain: string) => {
    await verifier.goto("/verify/signup");
    await verifier.getByLabel("Email").fill(`${unique()}@unit.example`);
    await verifier.getByLabel("Organisation name").fill(`Unit ${id}`);
    await verifier.getByLabel("Domain").fill(domain);
    await verifier.getByLabel("Password").fill(PASSWORD);
    await verifier.getByRole("button", { name: "Sign up" }).click();
  };
  // A name that is not in the DNS: both challenges are shown, and the check says so.
  await signUp(`${id}.invalid`);
  await expect(verifier).toHaveURL(`${PLATFORM}/verify/domain`);
  await expect(verifier.getByLabel("DNS record name")).toHaveValue(`_proofpass-challenge.${id}.invalid`);
  await expect(verifier.getByLabel("DNS record value")).toHaveValue(/^proofpass-verify=[\w-]{43}$/);
  const refused = verifier.waitForResponse((r) => r.url().endsWith("/verify-domain"));
  await verifier.getByRole("button", { name: "Check DNS" }).click();
  expect((await refused).status()).toBe(422);
  await expect(verifier.getByText("Pending domain")).toBeVisible();
  await verifier.getByRole("button", { name: "Sign out" }).click();
  await expect(verifier).toHaveURL(/\/verify\/login/);

  // A sample name in the demo waits for the admin.
  await signUp(`${id}.example`);
  await expect(verifier.getByText("A ProofPass admin approves every new organisation.")).toBeVisible();
  await verifier.goto("/verify");
  await expect(verifier).toHaveURL(`${PLATFORM}/verify/domain`);

  await admin.goto("/admin/signup");
  await admin.getByLabel("Email").fill(`${unique()}@unit.example`);
  await admin.getByLabel("Password").fill(PASSWORD);
  await admin.getByLabel("Access code").fill("not the code");
  await admin.getByRole("button", { name: "Create account" }).click();
  await expect(admin.getByText("The access code is not right.")).toBeVisible();
  await admin.getByLabel("Access code").fill(accessCode());
  await admin.getByRole("button", { name: "Create account" }).click();
  await expect(admin).toHaveURL(`${PLATFORM}/admin`);
  const row = admin.getByRole("row").filter({ hasText: `${id}.example` });
  await row.getByRole("button", { name: "Approve" }).click();
  await expect(admin.getByRole("dialog")).toContainText("Its domain is not verified");
  await admin.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect(row.getByRole("button", { name: "Approve" })).toHaveCount(0);

  await verifier.getByRole("button", { name: "Check again" }).click();
  await verifier.getByRole("link", { name: "New request" }).last().click();
  await expect(verifier.getByRole("button", { name: "Create request" }).last()).toBeVisible();
  for (const page of [verifier, admin]) await page.context().close();
});

for (const [name, origin] of [
  ["college", ISSUER],
  ["bridge", BRIDGE],
] as const)
  test(`TE-41 a new admin of the ${name} needs the access code`, async ({ browser }) => {
    const page = await openPage(browser);
    await page.goto(`${origin}/signup`);
    const email = `${unique()}@unit.example`;
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByLabel("Access code").fill("not the code");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "The access code is not right." })).toBeVisible();
    await page.getByLabel("Access code").fill(accessCode());
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText(email).first()).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/");
    await page.context().close();
  });
