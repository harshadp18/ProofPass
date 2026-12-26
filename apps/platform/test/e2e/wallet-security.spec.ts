/** TE-07, TE-08, TE-13 and TE-14: what the wallet refuses. The tests share one wallet. */
import { expect, test, type Page } from "@playwright/test";
import type { WalletRequestResponse } from "@proofpass/core/api/platform";
import type { WalletTestHooks } from "../../src/lib/wallet/test-hooks";
import {
  createRequest,
  openInWallet,
  openPage,
  pasteLink,
  receiveCredential,
  signInIssuer,
  signInVerifier,
  submitPassphrase,
  SYNC,
  unlock,
} from "./helpers";

test.describe.configure({ mode: "serial" });

let holder: Page;
let verifier: Page;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  const issuer = await openPage(browser);
  holder = await openPage(browser);
  verifier = await openPage(browser);
  await signInIssuer(issuer);
  await receiveCredential(holder, issuer, "002");
  await issuer.context().close();
  await signInVerifier(verifier);
});

test.afterAll(async () => {
  for (const page of [holder, verifier]) await page?.context().close();
});

test("TE-07 a link from a foreign origin gives the error card and no navigation", async () => {
  const real = new URL(await createRequest(verifier));
  const foreign = [
    `https://proofpass-login.example${real.pathname}`,
    // Starts with the platform origin, but is another host.
    `${real.origin}.evil.example${real.pathname}`,
    `http://localhost:3100@evil.example${real.pathname}`,
    `javascript:location.assign("${real.href}")`,
  ];
  for (const link of foreign) {
    const visited: string[] = [];
    const onRequest = (r: { url(): string }) => visited.push(r.url());
    await holder.goto("/wallet");
    await unlock(holder);
    await pasteLink(holder, link);
    holder.on("request", onRequest);
    await expect(
      holder.getByText("This QR code is not a ProofPass link. Do not enter any information."),
    ).toBeVisible();
    await expect(holder).toHaveURL(/\/wallet\/scan$/);
    await holder.waitForTimeout(500);
    holder.off("request", onRequest);
    expect(visited.filter((u) => u.includes("example") || u.includes("/requests/"))).toEqual([]);
  }
});

test("TE-08 a request that does not match its policy gives the red card without Approve", async () => {
  const changes: ((r: WalletRequestResponse) => WalletRequestResponse)[] = [
    (r) => ({ ...r, policy: { ...r.policy, policyHash: `0x${"ab".repeat(32)}` } }),
    // The hash is right, but the request asks for more than the policy allows.
    (r) => ({ ...r, requiredClaims: [...r.requiredClaims, "fullName"] }) as WalletRequestResponse,
  ];
  for (const change of changes) {
    const link = await createRequest(verifier);
    const id = link.split("/").pop()!;
    await holder.route(`**/api/v1/requests/${id}`, async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as WalletRequestResponse;
      await route.fulfill({ response, json: change(body) });
    });
    await holder.goto("/wallet");
    await unlock(holder);
    await pasteLink(holder, link);
    await expect(holder.getByText("Do not share", { exact: true })).toBeVisible();
    await expect(
      holder.getByText("This request asks for more than its stated purpose allows. Do not share."),
    ).toBeVisible();
    await expect(holder.getByRole("button", { name: /approve/i })).toHaveCount(0);
  }
});

test("TE-14 sharing while the wallet is locked gives VAULT_LOCKED and sends nothing", async () => {
  await holder.goto("/wallet");
  await unlock(holder);
  await openInWallet(holder, await createRequest(verifier));
  const sent: string[] = [];
  holder.on("request", (r) => sent.push(`${r.method()} ${new URL(r.url()).pathname}`));
  const id = new URL(holder.url()).pathname.split("/").pop()!;
  const outcome = await holder.evaluate(async (requestId) => {
    const { wallet, sendProof } = (window as unknown as { proofpassTest: WalletTestHooks })
      .proofpassTest;
    const credentialId = wallet.getState().vault!.credentials[0]!.id;
    const response = await fetch(`/api/v1/requests/${requestId}`);
    const request = (await response.json()) as WalletRequestResponse;
    wallet.getState().lock();
    try {
      await sendProof(request, request.requiredClaims, (proof) =>
        wallet.getState().present(credentialId, proof),
      );
      return "sent";
    } catch (e) {
      return (e as { code?: string }).code;
    }
  }, id);
  expect(outcome).toBe("VAULT_LOCKED");
  await holder.waitForTimeout(500);
  expect(sent.filter((r) => r.startsWith("POST"))).toEqual([]);
  await expect(verifier.getByText("Waiting for a response…")).toBeVisible();
});

test("TE-13 a changed vault cannot be unlocked and nothing is decrypted", async () => {
  await holder.goto("/wallet");
  await holder.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("proofpass-wallet");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const store = db.transaction("wallets", "readwrite").objectStore("wallets");
    await new Promise<void>((resolve, reject) => {
      // The only wallet of this browser.
      const read = store.openCursor();
      read.onsuccess = () => {
        const cursor = read.result!;
        const changed = (text: string) => (text[0] === "A" ? "B" : "A") + text.slice(1);
        const record = cursor.value as { ciphertext: string; box?: { ct: string } };
        const write = cursor.update(
          record.box
            ? { ...record, box: { ...record.box, ct: changed(record.box.ct) } }
            : { ...record, ciphertext: changed(record.ciphertext) },
        );
        write.onsuccess = () => resolve();
        write.onerror = () => reject(write.error);
      };
    });
    db.close();
  });
  await submitPassphrase(holder);
  await expect(
    // A synced wallet knows that the passphrase is right and only the data is not.
    holder.getByText(
      SYNC
        ? "Your wallet data could not be read."
        : "Wrong passphrase, or the wallet data has been changed.",
    ),
  ).toBeVisible();
  await expect(holder.getByText("Student enrolment")).toHaveCount(0);
  await expect(holder.getByRole("button", { name: "Unlock" })).toBeVisible();
});
