/** TE-58: several accounts in one browser, and the move of a wallet from before (DV-80). Sync on or off. */
import { expect, test, type Page } from "@playwright/test";
import { PLATFORM, studentPassword } from "./env";
import {
  addMarksheet,
  createInvite,
  createWallet,
  credential,
  holderName,
  logIn,
  openPage,
  PASSPHRASE,
  signInIssuer,
  signInVerifier,
  signOutOfWallet,
  unlock,
} from "./helpers";
import {
  act,
  addCredential,
  create,
  device,
  dump,
  finishRequest,
  look,
  openWalletPage,
  uniqueName,
  unlockAs,
} from "./wallet-hooks";

const REQUEST = "R".repeat(22);
const wrongAccount = "Username or passphrase is wrong.";
const otherAccount = "Incorrect username or passphrase. Try again.";

/** Writes a wallet exactly as the version before DV-80 did, in a database of version 1. */
async function oldWallet(page: Page, username: string | null): Promise<void> {
  await page.goto("/offline");
  await page.evaluate(
    async ([name, passphrase, requestId]) => {
      const b64u = (b: Uint8Array) =>
        btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
      const key = await crypto.subtle.deriveKey(
        { name: "PBKDF2", hash: "SHA-256", iterations: 600_000, salt },
        base,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt"],
      );
      const now = new Date().toISOString();
      const jwk = { kty: "EC", crv: "P-256", x: "x", y: "y", d: "d" };
      const credential = {
        id: "11111111-1111-4111-8111-111111111111",
        iss: "https://college.example",
        issuerName: "Test College",
        vct: "urn:proofpass:vct:student-enrolment:v1",
        sdJwt: "test~",
        holderPrivateJwk: jwk,
        claims: {},
        expiresAt: now,
        addedAt: now,
        source: "DIGITAL_OFFER",
      };
      // Without `scans`, as the first wallets of this format were.
      const plain = { v: 2, mailboxes: { "https://a.example": "secret" }, openRequests: [], credentials: [credential] };
      const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(plain)));
      const kdf = { name: "PBKDF2", hash: "SHA-256", iterations: 600_000, salt: b64u(salt) };
      const record = { v: 1, kdf, iv: b64u(iv), ciphertext: b64u(new Uint8Array(ct)), createdAt: now };
      const receipt = {
        id: "22222222-2222-4222-8222-222222222222",
        requestId,
        verifierName: "Shop",
        verifierDomain: "shop.example",
        purpose: "Test",
        disclosedClaimNames: [],
        outcome: "VERIFIED",
        code: "OK",
        credentialId: null,
        createdAt: now,
      };
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open("proofpass-wallet", 1);
        open.onupgradeneeded = () => {
          open.result.createObjectStore("meta");
          open.result.createObjectStore("receipts", { keyPath: "id" });
        };
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const tx = db.transaction(["meta", "receipts"], "readwrite");
      tx.objectStore("meta").put(record, "vault");
      if (name) tx.objectStore("meta").put({ username: name }, "profile");
      tx.objectStore("receipts").put(receipt);
      await new Promise((done) => (tx.oncomplete = done));
      db.close();
    },
    [username, PASSPHRASE, REQUEST] as const,
  );
}

test("TE-58 two accounts live beside each other, and none sees anything of the other", async ({ browser }) => {
  const page = await device(browser);
  const [one, two] = [uniqueName(), uniqueName()];
  expect(await create(page, one)).toBe("ok");
  const first = await addCredential(page);
  await finishRequest(page, REQUEST);
  expect(await look(page)).toMatchObject({ username: one, credentials: [first], receipts: [REQUEST] });

  await act(page, "signOut");
  expect(await look(page)).toMatchObject({ username: null, hasKey: false, credentials: [], receipts: [] });
  const signedOut = JSON.stringify(await dump(page));
  for (const secret of [one, PASSPHRASE, "Zebra", "Shop", first]) expect(signedOut).not.toContain(secret);

  // A wallet email is never synced, and here it needs no server.
  expect(await create(page, two, `${PASSPHRASE} two`)).toBe("ok");
  expect(await look(page)).toMatchObject({ username: two, credentials: [], receipts: [] });
  const second = await addCredential(page);
  await act(page, "signOut");

  // The passphrase of one account does not open the other.
  await openWalletPage(page);
  expect(await look(page)).toMatchObject({ status: "LOCKED", username: null });
  expect(await unlockAs(page, one, `${PASSPHRASE} two`)).toBe(wrongAccount);
  expect(await unlockAs(page, two)).toBe(wrongAccount);
  expect(await unlockAs(page, uniqueName())).toBe(wrongAccount);
  expect((await dump(page)).stores.wallets).toHaveLength(2);

  expect(await unlockAs(page, ` @${one.toUpperCase()} `)).toBe("ok");
  expect(await look(page)).toMatchObject({ credentials: [first], receipts: [REQUEST] });

  // "Lock" keeps the account: only its own name fits.
  await act(page, "lock");
  expect(await look(page)).toMatchObject({ status: "LOCKED", hasKey: false, credentials: [], receipts: [] });
  expect(await unlockAs(page, two, `${PASSPHRASE} two`)).toBe(otherAccount);
  expect(await unlockAs(page, "")).toBe("ok");

  // Removing one leaves the other as it is.
  await act(page, "reset");
  const left = await dump(page);
  expect(left.stores.wallets).toHaveLength(1);
  expect(left.stores.meta).toEqual([]);
  await openWalletPage(page);
  expect(await unlockAs(page, two, `${PASSPHRASE} two`)).toBe("ok");
  expect(await look(page)).toMatchObject({ credentials: [second], receipts: [] });
  await page.context().close();
});

test("TE-58 opening another account in one tab closes the first in every tab", async ({ browser }) => {
  const page = await device(browser);
  const [one, two] = [`${uniqueName()}@demo.proofpass`, uniqueName()];
  // The inbox of the first account answers late.
  let answer = () => {};
  const late = new Promise<void>((done) => (answer = done));
  await page.context().route("**/api/v1/wallet/inbox", async (route) => {
    await late;
    const request = {
      requestId: REQUEST,
      verifierName: "Shop",
      verifierDomain: "shop.example",
      purpose: "Test",
      createdAt: new Date().toISOString(),
      expiresAt: "2030-01-01T00:00:00.000Z",
    };
    await route.fulfill({ json: { requests: [request], issuerOrigins: [] } }).catch(() => undefined);
  });
  expect(await create(page, one, PASSPHRASE, { [PLATFORM]: "s".repeat(43) })).toBe("ok");
  const first = await addCredential(page);
  await page.waitForTimeout(500);

  const other = await page.context().newPage();
  await openWalletPage(other);
  expect(await look(other)).toMatchObject({ status: "LOCKED", username: one });
  expect(await unlockAs(other, one)).toBe("ok");
  // The same account may be open in two tabs.
  expect(await look(page)).toMatchObject({ status: "UNLOCKED", credentials: [first] });

  await act(other, "signOut");
  await expect.poll(async () => (await look(page)).status).toBe("LOCKED");
  expect(await look(page)).toMatchObject({ username: null, hasKey: false, credentials: [], receipts: [], mailboxes: [] });
  expect(await create(other, two)).toBe("ok");
  await expect.poll(async () => (await look(page)).username).toBe(two);
  answer();
  await page.waitForTimeout(500);
  for (const tab of [page, other]) expect(await look(tab)).toMatchObject({ credentials: [], inbox: 0, username: two });
  expect(await look(page)).toMatchObject({ status: "LOCKED", hasKey: false });
  await page.context().close();
});

test("TE-58 a wallet from before opens as before, with its receipts and in its own account only", async ({
  browser,
}) => {
  const context = await browser.newContext({ baseURL: PLATFORM });
  const page = await context.newPage();
  // A capital letter and an underscore were allowed.
  const name = `_${uniqueName()}X`;
  await oldWallet(page, name);
  await openWalletPage(page);
  expect(await look(page)).toMatchObject({ status: "LOCKED", username: name, receipts: [] });
  const moved = await dump(page);
  expect(moved.version).toBe(2);
  expect(moved.stores.wallets).toHaveLength(1);
  expect(moved.stores.meta!.map((m) => m.key).sort()).toEqual(["active", "receiptsOf"]);
  expect(moved.stores.receipts).toHaveLength(1);

  // Someone else uses the browser first: the old receipts are not theirs.
  await act(page, "signOut");
  await openWalletPage(page);
  expect(await create(page, uniqueName())).toBe("ok");
  expect((await look(page)).receipts).toEqual([]);
  await act(page, "signOut");
  await openWalletPage(page);
  expect(await unlockAs(page, name, `${PASSPHRASE}s`)).toBe(wrongAccount);
  expect(await unlockAs(page, name)).toBe("ok");
  const seen = { credentials: ["11111111-1111-4111-8111-111111111111"], receipts: [REQUEST], mailboxes: ["https://a.example"] };
  expect(await look(page)).toMatchObject({ ...seen, sync: "OFF" });
  expect((await dump(page)).stores.receipts).toEqual([]);
  // The old receipt is encrypted now, and a new one for the same request replaces it.
  await finishRequest(page, REQUEST);
  await openWalletPage(page);
  expect(await unlockAs(page, name)).toBe("ok");
  expect(await look(page)).toMatchObject(seen);
  await act(page, "clearReceipts");
  expect((await look(page)).receipts).toEqual([]);
  await context.close();
});

test("TE-58 a wallet from before without a name is kept until someone opens it with one", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: PLATFORM });
  const page = await context.newPage();
  await oldWallet(page, null);
  await openWalletPage(page);
  expect(await look(page)).toMatchObject({ status: "LOCKED", username: null });
  const name = uniqueName();
  expect(await unlockAs(page, "")).toBe(wrongAccount);
  expect(await unlockAs(page, name, `${PASSPHRASE}s`)).toBe(wrongAccount);
  expect((await dump(page)).stores.meta!.map((m) => m.key)).toEqual(["vault"]);
  expect(await unlockAs(page, name)).toBe("ok");
  expect(await look(page)).toMatchObject({ username: name, receipts: [REQUEST], credentials: ["11111111-1111-4111-8111-111111111111"] });
  const after = await dump(page);
  expect([after.stores.wallets!.length, after.stores.receipts]).toEqual([1, []]);
  // It is open now, so it survives a reload (DV-81).
  expect(after.stores.meta!.map((m) => m.key)).toEqual(["active", "reload"]);
  await context.close();
});

/** The first time a demo student opens their wallet in this browser. */
async function openStudent(page: Page, email: string): Promise<void> {
  await page.goto("/wallet/setup?mode=signup");
  await page.getByLabel("Username").fill(email);
  await page.getByLabel("Passphrase", { exact: true }).fill(studentPassword());
  await page.getByRole("button", { name: "Create wallet" }).click();
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();
  await expect(page.getByText("No credentials yet").first()).toBeVisible();
}
const inboxLink = (page: Page) => page.getByRole("link", { name: /^Activity \d+$/ });

test("TE-58 one person and two students use one browser, and each finds only their own documents and inbox", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const [page, issuer, verifier] = [await openPage(browser), await openPage(browser), await openPage(browser)];
  const [student, other] = ["student004@demo.proofpass", "student005@demo.proofpass"];
  await Promise.all([signInIssuer(issuer), signInVerifier(verifier)]);
  await page.goto("/wallet/setup?mode=signup");
  await createWallet(page);
  await expect(page.getByRole("heading", { name: "My credentials" })).toBeVisible();
  await addMarksheet(page);
  await signOutOfWallet(page);

  // The student receives a credential in the same browser.
  await openStudent(page, student);
  // By its link: other tests issue to the same student, and the inbox shows their offers too.
  await page.goto((await createInvite(issuer, "004")).link);
  await unlock(page);
  await page.getByRole("button", { name: "Add to my wallet" }).click();
  // The page of the offer has the same heading.
  await expect(page).toHaveURL(`${PLATFORM}/wallet`);
  await expect(credential(page, "Student enrolment")).toBeVisible();
  await expect(credential(page, "Marksheet")).toHaveCount(0);
  await signOutOfWallet(page);

  // Back to the first person, and then the other way round.
  await page.goto("/wallet");
  await logIn(page, holderName(page));
  await expect(credential(page, "Marksheet")).toBeVisible();
  await expect(credential(page, "Student enrolment")).toHaveCount(0);
  await signOutOfWallet(page);

  // A request for the first student is not in the inbox of the second.
  await verifier.goto("/verify");
  await verifier.getByRole("heading", { name: "Student discount eligibility" }).click();
  await verifier.getByLabel("Wallet email (optional)").fill(student);
  await verifier.getByRole("button", { name: "Create request" }).last().click();
  await expect(verifier.getByText("Waiting for a response…")).toBeVisible();
  const inbox = () => page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/wallet/inbox" && r.ok());
  const read = inbox();
  await openStudent(page, other);
  await read;
  await page.getByRole("link", { name: /^Activity/ }).first().click();
  await expect(page.getByRole("heading", { name: "Activity", level: 1 })).toBeVisible();
  await inbox();
  await expect(page.getByText("Acme Internships")).toHaveCount(0);
  await signOutOfWallet(page);

  await page.goto("/wallet");
  await logIn(page, student, studentPassword());
  await expect(credential(page, "Student enrolment")).toBeVisible();
  await expect(credential(page, "Marksheet")).toHaveCount(0);
  await inboxLink(page).click();
  await expect(page.getByText("Acme Internships")).toBeVisible();
  for (const p of [page, issuer, verifier]) await p.context().close();
});
