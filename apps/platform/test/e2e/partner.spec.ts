/** TE-20: the Demo Cinema website, in the same tab and with the phone path. */
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { urlFor } from "../integration/test-env";
import { PARTNER, partnerKey, PLATFORM } from "./env";
import { openPage, receiveCredential, signInIssuer, unlock } from "./helpers";

test("TE-20 the cinema unlocks the booking and learns only the age fact", async ({ browser }) => {
  test.setTimeout(180_000);
  const sql = postgres(urlFor("pp_platform"), { max: 1 });
  const disclosedBy = async (id: string) =>
    (await sql`select disclosed_claims as c from platform.verification_requests where id = ${id}`)[0]!.c as object;
  const consoleErrors: string[] = [];
  const page = await openPage(browser, consoleErrors);
  const issuer = await openPage(browser);
  const leaks: string[] = [];
  page.on("response", (response) => {
    if (!response.url().startsWith(PARTNER)) return;
    void response.text().then(
      (text) => text.includes(partnerKey()) && leaks.push(response.url()),
      () => undefined,
    );
  });

  await signInIssuer(issuer);
  await receiveCredential(page, issuer, "004");

  // Same tab: cinema → wallet → cinema.
  await page.goto(PARTNER);
  await page.getByRole("button", { name: "Verify age with ProofPass" }).click();
  await page.waitForURL(`${PLATFORM}/wallet/**`);
  await unlock(page);
  await expect(page.getByText("Demo Cinema", { exact: true })).toBeVisible();
  await expect(page.getByText("You will share 1 item: Over 18")).toBeVisible();
  const requestId = new URL(page.url()).pathname.split("/").pop()!;
  await page.getByRole("button", { name: "Approve and share" }).click();
  await expect(page.getByRole("button", { name: "Return now" })).toBeVisible();
  await expect(page.getByText("Age verified. Booking unlocked.")).toBeVisible();
  await expect(page).toHaveURL(`${PARTNER}/`);
  expect(page.context().pages()).toHaveLength(1);
  expect(await disclosedBy(requestId)).toEqual({ ageOver18: true });
  // The result was shown once, and the cookie is gone.
  await page.reload();
  await expect(page.getByRole("button", { name: "Verify age with ProofPass" })).toBeVisible();

  // A return with a changed state, or with a typed result, unlocks nothing.
  await page.getByRole("button", { name: "Verify age with ProofPass" }).click();
  await page.waitForURL(`${PLATFORM}/wallet/**`);
  const cookie = (await page.context().cookies(PARTNER)).find((c) => c.name === "pp_check")!;
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  const [id] = cookie.value.split(".");
  await page.goto(`${PARTNER}/verify/callback?pp_request=${id}&pp_state=${"x".repeat(43)}`);
  await expect(page.getByText("This response doesn't belong to your session.")).toBeVisible();
  const typed = Buffer.from(
    JSON.stringify({ exp: Date.now() + 50_000, booking: { kind: "UNLOCKED" } }),
  ).toString("base64url");
  await page.goto(`${PARTNER}/?result=${typed}.${"x".repeat(43)}`);
  await expect(page.getByRole("button", { name: "Verify age with ProofPass" })).toBeVisible();
  await expect(page.getByText("Booking unlocked")).toHaveCount(0);

  // Phone path: the wallet is somewhere else, the cinema page polls.
  await page.getByRole("button", { name: "Use my phone instead" }).click();
  await expect(page.getByRole("img", { name: /QR code/ })).toBeVisible();
  const link = await page
    .getByRole("link", { name: "Open ProofPass on this device" })
    .getAttribute("href");
  const phone = await page.context().newPage();
  await phone.goto(link!);
  await unlock(phone);
  await phone.getByRole("button", { name: "Approve and share" }).click();
  await expect(phone.getByRole("button", { name: "Done" })).toBeVisible();
  await expect(page.getByText("Age verified. Booking unlocked.")).toBeVisible();

  expect(leaks).toEqual([]);
  expect(consoleErrors).toEqual([]);
  await sql.end();
});
