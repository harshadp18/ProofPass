/**
 * TE-24 to TE-26, TE-28, TE-31, TE-42, TE-44, TE-45 and TE-50 to TE-52: a checked document becomes a
 * credential, a changed one does not.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { BRIDGE, PLATFORM } from "./env";
import QRCode from "qrcode";
import { createWallet, lockWallet, openInWallet, openPage, signInVerifier, unlock } from "./helpers";

test.describe.configure({ mode: "serial" });

const LABEL = "Document cryptographically authentic; holder biometric/OTP binding on roadmap";
const CHANGED =
  "This copy was changed or saved again after signing. Download it again from DigiLocker.";
const UNSIGNED = "This copy has no signature. It may be a print, scan or compressed copy.";
const picture = (name: string) => `public/demo/${name}.png`;

let holder: Page;
let verifier: Page;
const consoleErrors: string[] = [];
const sent: { url: string; body: Buffer }[] = [];
/** Times of the document checks in the last minute. */
let checks: number[] = [];

test.beforeAll(async ({ browser }) => {
  holder = await openPage(browser, consoleErrors);
  verifier = await openPage(browser, consoleErrors);
  holder.on("request", (r) => {
    const body = r.postDataBuffer();
    if (body) sent.push({ url: r.url(), body });
    if (/\/attest\/(?!nonce)/.test(r.url())) checks.push(Date.now());
  });
});
test.beforeEach(async () => {
  // The deployed bridge checks 10 documents a minute for one address; one test needs up to 6.
  checks = checks.filter((time) => time > Date.now() - 61_000);
  if (BRIDGE.startsWith("https:") && checks.length > 4) await holder.waitForTimeout(61_000);
});
test.afterAll(async () => {
  for (const page of [holder, verifier]) await page.context().close();
});

/** Records the forms that the page sends: the request events have no file parts. */
const recordForms = () =>
  holder.evaluate(() => {
    const forms: [string, string][][] = [];
    Object.assign(window, { forms });
    const real = window.fetch;
    window.fetch = async (url, init) => {
      if (init?.body instanceof FormData) {
        const parts: [string, string][] = [];
        for (const [key, value] of init.body) {
          if (typeof value === "string") parts.push([key, value]);
          else {
            const bytes = new Uint8Array(await value.arrayBuffer());
            const text = Array.from(bytes, (b) => String.fromCharCode(b)).join("");
            parts.push([key, `${value.name} ${btoa(text)}`]);
          }
        }
        forms.push(parts);
      }
      return real(url, init);
    };
  });
const recordedForms = () =>
  holder.evaluate(() => (window as unknown as { forms: [string, string][][] }).forms);

/** The holder says that it is their document. Nothing is sent before that. */
async function startCheck(): Promise<void> {
  await holder.getByRole("button", { name: "Check document" }).click();
  const question = holder.getByRole("dialog", { includeHidden: false });
  await expect(question.getByRole("heading", { name: "Is this your document?" })).toBeVisible();
  await question.getByRole("button", { name: "Yes, it is mine" }).click();
}

async function check(file: string, input = "Aadhaar document"): Promise<void> {
  await holder.getByLabel(input).setInputFiles(file);
  const consent = holder.getByRole("checkbox");
  await expect(consent).not.toBeChecked();
  const button = holder.getByRole("button", { name: "Check document" });
  await expect(button).toBeDisabled();
  await consent.check();
  await startCheck();
}

/** The verifier asks, and the holder opens the request. */
async function answerRequest(policy: RegExp): Promise<void> {
  await verifier.goto("/verify");
  await verifier.getByRole("heading", { name: policy }).first().click();
  await verifier.getByRole("button", { name: "Create request" }).last().click();
  await expect(verifier.getByText("Waiting for a response…")).toBeVisible();
  const id = new URL(verifier.url()).pathname.split("/").pop()!;
  await holder.goto("/wallet");
  await unlock(holder);
  await openInWallet(holder, `${PLATFORM}/wallet/r/${id}`);
}

test("TE-25 a changed document and an unknown signer issue nothing", async () => {
  await holder.goto("/wallet/document");
  await expect(holder.getByRole("heading", { name: "Create your wallet" })).toBeVisible();
  await createWallet(holder);
  await expect(holder.getByRole("heading", { name: "Add a document" })).toBeVisible();
  await expect(holder.getByText("Verified issuer")).toBeVisible();

  await check(picture("aadhaar-tampered"));
  const red = holder.getByRole("alert").filter({ hasText: "Document check" });
  await expect(red).toContainText("This document was changed. Nothing was issued.");
  await expect(red.locator(".text-bad")).toBeVisible();
  await expect(holder.getByRole("button", { name: "Add to my wallet" })).toHaveCount(0);

  await holder.getByRole("button", { name: "Try another document" }).click();
  await check(picture("aadhaar-stranger"));
  const amber = holder.getByRole("alert").filter({ hasText: "Document check" });
  await expect(amber).toContainText("We couldn't verify a trusted signature. Nothing was issued.");
  await expect(amber.locator(".text-warn")).toBeVisible();

  await holder.getByRole("link", { name: "Back to wallet" }).click();
  await expect(holder.getByText("No credentials yet").first()).toBeVisible();
});

test("TE-24 a checked document is stored and shares only one age fact", async () => {
  await holder.getByRole("link", { name: "Add a document" }).click();
  sent.length = 0;
  await check(picture("aadhaar-holder-one"));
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

  await holder.getByRole("heading", { name: "Verified ID (Aadhaar)" }).click();
  await expect(holder.getByText(LABEL)).toBeVisible();
  await expect(holder.getByText("Test document")).toBeVisible();
  // It is in the encrypted vault: after a lock a new page load needs the passphrase.
  await lockWallet(holder);
  await holder.reload();
  await expect(holder.getByRole("heading", { name: "Unlock your wallet" })).toBeVisible();
  await unlock(holder);

  await signInVerifier(verifier);
  await answerRequest(/21/);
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

test("TE-26 a signed marksheet shares only that class 12 is passed", async () => {
  const pdf = (name: string) => `public/demo/marksheet-${name}.pdf`;
  await holder.goto("/wallet/document");
  await unlock(holder);
  await holder.getByRole("tab", { name: "Marksheet" }).click();
  const refusals = [
    ["tampered", "This document was changed. Nothing was issued.", CHANGED, "DIGEST_MISMATCH"],
    ["unsigned", "We couldn't verify a trusted signature.", UNSIGNED, "NO_SIGNATURE"],
    ["personal-cert", "We couldn't verify a trusted signature.", "signed with a private person's certificate", "SIGNER_NOT_ALLOWLISTED"],
    ["lookalike", "We couldn't verify a trusted signature.", "we don't recognise the authority behind it.", "CHAIN_NOT_TRUSTED"],
    ["appended", "This document was changed. Nothing was issued.", CHANGED, "BYTES_OUTSIDE_SIGNATURE"],
  ] as const;
  for (const [name, verdict, reason, code] of refusals) {
    await check(pdf(name), "Signed PDF");
    const card = holder.getByRole("alert").filter({ hasText: "Document check" });
    await expect(card).toContainText(verdict);
    await expect(card).toContainText(reason);
    // In small text, so that a tester can report it.
    await expect(card.getByText(code, { exact: true })).toBeVisible();
    await expect(holder.getByRole("button", { name: "Add to my wallet" })).toHaveCount(0);
    await holder.getByRole("button", { name: "Try another document" }).click();
  }

  await check(pdf("good"), "Signed PDF");
  await expect(holder.getByRole("heading", { name: "Signature verified" })).toBeVisible();
  for (const text of ["Demo State Board", "81.50%", "Test document", LABEL])
    await expect(holder.getByText(text).first()).toBeVisible();
  await holder.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);

  await answerRequest(/class 12/i);
  await expect(holder.getByText("You will share 1 item: Passed class 12")).toBeVisible();
  await holder.getByRole("button", { name: "Approve and share" }).click();
  await expect(holder.getByRole("heading", { name: "Shared" })).toBeVisible();
  await expect(verifier.getByText("VERIFIED", { exact: true }).first()).toBeVisible();
  await expect(verifier.getByText("Passed class 12").first()).toBeVisible();
  for (const secret of ["Demo Holder Two", "81.50%", "2025"])
    await expect(verifier.getByText(secret)).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test("TE-31 a whole e-Aadhaar, a photo and a pasted picture are read on the device", async () => {
  await holder.goto("/wallet/document");
  await unlock(holder);
  const verified = holder.getByRole("heading", { name: "Signature verified" });
  const again = async () => {
    await holder.goto("/wallet/document");
    await unlock(holder);
    await expect(holder.getByRole("button", { name: "Upload document" })).toBeVisible();
  };
  sent.length = 0;

  await check("public/demo/aadhaar-letter.pdf");
  await expect(verified).toBeVisible();
  await expect(holder.getByText("Demo Holder One")).toBeVisible();

  // The password opens the PDF here; a wrong one is refused.
  await again();
  await holder.getByLabel("Aadhaar document").setInputFiles("public/demo/aadhaar-letter-locked.pdf");
  await holder.getByLabel("Password of the PDF").fill("WRONG2001");
  await holder.getByRole("button", { name: "Open PDF" }).click();
  await expect(holder.getByText(/password/i).filter({ hasText: /not|wrong/i }).first()).toBeVisible();
  await holder.getByLabel("Password of the PDF").fill("DEMO2001");
  await holder.getByRole("button", { name: "Open PDF" }).click();
  await holder.getByRole("checkbox").check();
  await startCheck();
  await expect(verified).toBeVisible();

  // A picture from the clipboard.
  await again();
  const image = readFileSync(picture("aadhaar-holder-one")).toString("base64");
  await holder.evaluate((data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([bytes], "qr.png", { type: "image/png" }));
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true }));
  }, image);
  await holder.getByRole("checkbox").check();
  await startCheck();
  await expect(verified).toBeVisible();

  // Only the nonce and the digits of the code left the browser: no file and no password.
  expect(new Set(sent.map((r) => r.url))).toEqual(
    new Set([`${BRIDGE}/api/v1/attest/nonce`, `${BRIDGE}/api/v1/attest/aadhaar-qr`]),
  );
  for (const { body } of sent) {
    expect(body.length).toBeLessThan(10_000);
    for (const text of ["DEMO2001", "WRONG2001", "%PDF"]) expect(body.includes(text)).toBe(false);
  }

  // A reader that cannot be loaded gives a message and not an endless "Reading".
  await again();
  expect(consoleErrors).toEqual([]);
  await holder.evaluate(() => {
    const Real = window.Worker;
    window.Worker = class extends Real {
      constructor() {
        super("/no-such-file.js");
      }
    };
  });
  await holder.getByLabel("Aadhaar document").setInputFiles(picture("aadhaar-holder-one"));
  await expect(holder.getByText("The reader for documents could not be loaded.")).toBeVisible();
  consoleErrors.length = 0; // The browser logs the missing file.

  // The old XML code has no signature.
  await again();
  sent.length = 0;
  const xml = '<?xml version="1.0" encoding="UTF-8"?><PrintLetterBarcodeData uid="x" name="Demo"/>';
  await holder.getByLabel("Aadhaar document").setInputFiles({
    name: "old.png",
    mimeType: "image/png",
    buffer: await QRCode.toBuffer(xml, { scale: 8 }),
  });
  await expect(
    holder.getByText(
      "This is an older unsigned Aadhaar XML QR code without a UIDAI digital signature. Please download a fresh e-Aadhaar PDF from myaadhaar.uidai.gov.in and upload the PDF directly here.",
    ),
  ).toBeVisible();
  expect(sent).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("TE-42 a picture of a marksheet is verified only by a signed QR code", async () => {
  await holder.goto("/wallet/document");
  await unlock(holder);
  await holder.getByRole("tab", { name: "Marksheet" }).click();
  const input = holder.getByLabel("Signed PDF or picture");
  const notVerified = holder.getByText("Picture scanned, not verified");
  sent.length = 0;

  const refused = async () => {
    await expect(notVerified).toBeVisible();
    await expect(
      holder.getByText(
        "Photos and scans can't be verified, because a printed page no longer carries the digital signature. In DigiLocker, open Issued Documents, download the original PDF, and upload that file without opening, editing or printing it first.",
      ),
    ).toBeVisible();
    await expect(holder.getByText("UNSIGNED_IMAGE", { exact: true })).toBeVisible();
    await expect(holder.getByText("Signature verified")).toHaveCount(0);
    await expect(holder.getByRole("button", { name: "Check document" })).toHaveCount(0);
  };

  // A code with a link: nothing leaves the browser, nothing looks verified, and the link stays shut.
  await input.setInputFiles(picture("marksheet-qr-link"));
  await refused();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet/document`);

  // No code at all, as a JPEG.
  const jpeg = await holder.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 300;
    canvas.getContext("2d")!.fillRect(20, 20, 60, 60);
    return canvas.toDataURL("image/jpeg").split(",")[1]!;
  });
  const photo = { name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from(jpeg, "base64") };
  // Each time from a new page, so that the message is a new one.
  const again = async () => {
    await holder.goto("/wallet/document");
    await unlock(holder);
    await holder.getByRole("tab", { name: "Other document" }).click();
  };
  const webp = await holder.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 300;
    return canvas.toDataURL("image/webp").split(",")[1]!;
  });
  for (const file of [
    photo,
    { ...photo, name: "marksheet.pdf", mimeType: "application/pdf" },
    { name: "scan.webp", mimeType: "image/webp", buffer: Buffer.from(webp, "base64") },
  ]) {
    await again();
    await input.setInputFiles(file);
    await refused();
  }
  expect(sent).toEqual([]);

  // An Aadhaar code has its own tab and its own consent text.
  await again();
  await input.setInputFiles(picture("aadhaar-holder-one"));
  await expect(holder.getByText("This looks like an Aadhaar QR code")).toBeVisible();
  expect(sent).toEqual([]);
  await holder.getByRole("button", { name: "Open the Aadhaar tab" }).click();
  await expect(holder.getByRole("tab", { name: "Aadhaar" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await holder.getByRole("tab", { name: "Marksheet" }).click();

  // The signed code: its text is checked, the picture stays here.
  await check(picture("marksheet-qr-signed"), "Signed PDF or picture");
  await expect(holder.getByRole("heading", { name: "Signature verified" })).toBeVisible();
  await expect(holder.getByText("Test document").first()).toBeVisible();
  expect(sent.map((r) => r.url)).toEqual([
    `${BRIDGE}/api/v1/attest/nonce`,
    `${BRIDGE}/api/v1/attest/signed-qr`,
  ]);
  for (const { body } of sent) expect(body.includes("PNG")).toBe(false);
  expect(consoleErrors).toEqual([]);
});

test("TE-28 other documents of a locker become the right credential", async () => {
  for (const [file, title, value] of [
    ["locker-degree", "Degree Certificate", "Bachelor of Engineering in Computer Engineering"],
    ["locker-licence", "Driving licence", "2041-08-14"],
    ["locker-income", "DigiLocker Document", "Income certificate"],
  ] as const) {
    await holder.goto("/wallet/document");
    await unlock(holder);
    await holder.getByRole("tab", { name: "Other document" }).click();
    await check(`public/demo/${file}.pdf`, "Signed PDF or picture");
    await expect(holder.getByRole("heading", { name: "Signature verified" })).toBeVisible();
    for (const text of [title, value, "ProofPass Test Locker", "Test document"])
      await expect(holder.getByText(text).first()).toBeVisible();
    await holder.getByRole("button", { name: "Add to my wallet" }).click();
    await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  }
  await answerRequest(/degree verification/i);
  await holder.getByRole("button", { name: "Approve and share" }).click();
  await expect(holder.getByRole("heading", { name: "Shared" })).toBeVisible();
  await expect(verifier.getByText("VERIFIED", { exact: true }).first()).toBeVisible();
  await expect(verifier.getByText("Demo Holder One")).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test("TE-44 an older format is read, and another company's file gives no facts", async () => {
  const open = async (name: string) => {
    await holder.goto("/wallet/document");
    await unlock(holder);
    await holder.getByRole("tab", { name: "Marksheet" }).click();
    await check(`public/demo/marksheet-${name}.pdf`, "Signed PDF or picture");
  };
  await open("rsa-sha1");
  await expect(holder.getByRole("heading", { name: "Signature verified" })).toBeVisible();
  for (const text of ["Demo State Board", "81.50%", "Test document"])
    await expect(holder.getByText(text).first()).toBeVisible();

  await open("company");
  await expect(
    holder.getByText(
      "Signed by Example Trading Company. ProofPass does not recognise this organisation as an issuer.",
    ),
  ).toBeVisible();
  await expect(holder.getByText("Signed document", { exact: true })).toBeVisible();
  await expect(holder.getByText(LABEL)).toBeVisible();
  for (const fact of ["Demo Holder Two", "81.50%", "Passed class 12"])
    await expect(holder.getByText(fact)).toHaveCount(0);
  await holder.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  await expect(holder.getByRole("heading", { name: "Signed document" })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test("TE-45 the kind of a PDF decides, not the tab, and an Aadhaar PDF is never sent", async () => {
  const input = holder.getByLabel("Signed PDF or picture");
  const open = async (tab: string) => {
    await holder.goto("/wallet/document");
    await unlock(holder);
    await holder.getByRole("tab", { name: tab }).click();
  };
  const consent = (text: RegExp) => expect(holder.getByRole("checkbox", { name: text })).toBeVisible();
  const agree = async () => {
    await holder.getByRole("checkbox").check();
    await startCheck();
    await expect(holder.getByRole("heading", { name: "Signature verified" })).toBeVisible();
  };
  const { PDFDocument } = createRequire(resolve("../../packages/attest/package.json"))(
    "pdf-lib",
  ) as { PDFDocument: { load(b: Buffer): Promise<Pdf>; create(): Promise<Pdf> } };
  interface Pdf {
    addPage(): Page_;
    getPage(n: number): Page_;
    save(): Promise<Uint8Array>;
  }
  interface Page_ {
    drawText(text: string, at: { x: number; y: number; size: number }): void;
  }
  /** Invented: the words by which such a file is recognised, and a masked number of zeros. */
  const aadhaarPdf = async (pdf: Pdf, page: Page_) => {
    page.drawText("Unique Identification Authority of India", { x: 56, y: 700, size: 11 });
    page.drawText("XXXX XXXX 0000", { x: 56, y: 680, size: 11 });
    return { name: "a.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()) };
  };

  // On the wrong tab: the QR code is read here, and only its digits are sent.
  sent.length = 0;
  await open("Marksheet");
  const letter = await PDFDocument.load(readFileSync("public/demo/aadhaar-letter.pdf"));
  await input.setInputFiles(await aadhaarPdf(letter, letter.getPage(0)));
  await expect(holder.getByText("This looks like another kind of document: Aadhaar.")).toBeVisible();
  await consent(/The address, photo, reference number and QR code are not kept/);
  expect(sent).toEqual([]);
  await agree();
  expect(sent.map((r) => r.url)).toEqual([
    `${BRIDGE}/api/v1/attest/nonce`,
    `${BRIDGE}/api/v1/attest/aadhaar-qr`,
  ]);
  for (const { body } of sent) expect(body.includes("%PDF")).toBe(false);

  // Without a code nothing leaves the browser.
  sent.length = 0;
  await open("Other document");
  const empty = await PDFDocument.create();
  await input.setInputFiles(await aadhaarPdf(empty, empty.addPage()));
  await expect(
    holder.getByText(
      "This Aadhaar PDF has no signed QR code we can check. Download e-Aadhaar from the UIDAI website and try again.",
    ),
  ).toBeVisible();
  await expect(holder.getByText("AADHAAR_NO_QR", { exact: true })).toBeVisible();
  expect(sent).toEqual([]);

  await input.setInputFiles("public/demo/marksheet-good.pdf");
  await expect(holder.getByText("This looks like another kind of document: Marksheet.")).toBeVisible();
  await consent(/your name, board, exam, year, result and percentage/);
  await agree();
  await expect(holder.getByText(/^Signed on \d+ \w+ 20\d\d\.$/)).toBeVisible();

  await open("Marksheet");
  await input.setInputFiles("public/demo/locker-income.pdf");
  await expect(holder.getByText("This is a sensitive document")).toBeVisible();
  await holder.getByRole("button", { name: "Cancel" }).click();

  // A licence has its own consent text, and its credential answers the policy again.
  await input.setInputFiles("public/demo/locker-licence.pdf");
  await consent(/The licence number, address, blood group and file are not kept/);
  await agree();
  await holder.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  await answerRequest(/driving licence/i);
  await holder.getByRole("button", { name: "Approve and share" }).click();
  await expect(holder.getByRole("heading", { name: "Shared" })).toBeVisible();
  await expect(verifier.getByText("VERIFIED", { exact: true }).first()).toBeVisible();
  for (const secret of ["Demo Holder One", "2001"])
    await expect(verifier.getByText(secret)).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test("TE-50 a paper that gives no credential of its own still shows its kind and its signer", async () => {
  const open = async (name: string) => {
    await holder.goto("/wallet/document");
    await unlock(holder);
    await holder.getByRole("tab", { name: "Other document" }).click();
    await check(`public/demo/locker-${name}.pdf`, "Signed PDF or picture");
    await expect(holder.getByRole("heading", { name: "Signature verified" })).toBeVisible();
  };
  // The two layouts of DigiLocker, in two columns.
  await open("licence-locker");
  for (const text of ["Driving licence", "2045-03-15", "DEMO HOLDER ONE", "Test document"])
    await expect(holder.getByText(text).first()).toBeVisible();
  await open("degree-nad");
  for (const text of ["BACHELOR OF TECHNOLOGY (CIVIL ENGINEERING)", "8.63 CGPA", "2023"])
    await expect(holder.getByText(text).first()).toBeVisible();
  await expect(holder.getByText(/DEMO0001|APAAR/)).toHaveCount(0);

  await open("licence-expired");
  await expect(holder.getByText("this licence is not valid today")).toBeVisible();
  await expect(holder.getByText("Signed document", { exact: true })).toBeVisible();
  await holder.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);

  // A verifier can ask for it, and sees who signed what; the name is not offered at all.
  await verifier.goto("/verify");
  await verifier.getByRole("heading", { name: "Genuine signed document" }).first().click();
  // The other policy with an authority has no type to choose.
  const choices = verifier.getByRole("button", { name: "Document type" }).locator("xpath=..");
  for (const claim of ["Document type", "Issuing authority"])
    await choices.getByRole("button", { name: claim }).click();
  await verifier.getByRole("button", { name: "Create request" }).last().click();
  await expect(verifier.getByText("Waiting for a response…")).toBeVisible();
  const id = new URL(verifier.url()).pathname.split("/").pop()!;
  await holder.goto("/wallet");
  await unlock(holder);
  await openInWallet(holder, `${PLATFORM}/wallet/r/${id}`);
  for (const claim of ["Document type", "Issuing authority"])
    await holder.getByRole("switch", { name: claim }).click();
  await holder.getByRole("button", { name: "Approve and share" }).click();
  await expect(holder.getByRole("heading", { name: "Shared" })).toBeVisible();
  await expect(verifier.getByText("VERIFIED", { exact: true }).first()).toBeVisible();
  for (const text of ["ProofPass Test Locker", "Driving licence", "RTO, DEMOPUR", LABEL, "Test document"])
    await expect(verifier.getByText(text).first()).toBeVisible();
  await expect(verifier.getByText("DEMO HOLDER ONE")).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test("TE-51 a forwarded PDF is known by its bytes, and a copy that was saved again is called so", async () => {
  const input = holder.getByLabel("Signed PDF or picture");
  const ready = holder.getByRole("heading", { name: "File ready. Check it?" });
  const original = readFileSync("public/demo/marksheet-good.pdf");
  await holder.goto("/wallet/document");
  await unlock(holder);
  await holder.getByRole("tab", { name: "Marksheet" }).click();
  // A phone greys out what does not fit the list, so there is none.
  await expect(input).not.toHaveAttribute("accept");
  sent.length = 0;
  for (const [name, mimeType] of [
    ["DOC-20261224-WA0003.pdf", "application/pdf"],
    ["12th (1).pdf", "application/octet-stream"],
    ["12th.pdf.pdf", ""],
    ["DOC-20261224-WA0003", ""],
  ] as const) {
    await input.setInputFiles({ name, mimeType, buffer: original });
    await expect(ready).toBeVisible();
    await expect(holder.getByRole("checkbox", { name: /your name, board, exam, year/ })).toBeVisible();
    await holder.getByRole("button", { name: "Cancel" }).click();
  }
  // Dropped on the page.
  const data = await holder.evaluateHandle((bytes) => {
    const transfer = new DataTransfer();
    const file = Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0));
    transfer.items.add(new File([file], "12th", { type: "application/octet-stream" }));
    return transfer;
  }, original.toString("base64"));
  await holder.getByText(/^Drag and drop, paste or choose/).dispatchEvent("drop", { dataTransfer: data });
  await expect(ready).toBeVisible();
  expect(sent).toEqual([]);

  // "No" sends nothing.
  await holder.getByRole("checkbox").check();
  await holder.getByRole("button", { name: "Check document" }).click();
  await expect(holder.getByRole("dialog")).toContainText("Name on the document: Demo Holder Two");
  await holder.getByRole("button", { name: "No", exact: true }).click();
  await expect(holder.getByText("The document was not sent.")).toBeVisible();
  await expect(ready).toHaveCount(0);
  expect(sent).toEqual([]);

  // "Yes" sends the bytes of the file, every one as it was, and not its name.
  await recordForms();
  await input.setInputFiles({ name: "12th", mimeType: "", buffer: original });
  await holder.getByRole("checkbox").check();
  await startCheck();
  await expect(holder.getByRole("heading", { name: "Signature verified" })).toBeVisible();
  const forms = (await recordedForms()).map((parts) => Object.fromEntries(parts));
  expect(forms).toEqual([
    {
      proof: expect.any(String),
      consent: "true",
      file: `document.pdf ${original.toString("base64")}`,
    },
  ]);

  // Another program saved the file again: its signature is packed or no longer fits.
  const { PDFDocument } = createRequire(resolve("../../packages/attest/package.json"))("pdf-lib") as {
    PDFDocument: { load(b: Buffer): Promise<{ save(o: object): Promise<Uint8Array> }> };
  };
  for (const useObjectStreams of [true, false]) {
    await holder.getByRole("button", { name: /^(Discard|Try another document)$/ }).click();
    const again = await (await PDFDocument.load(original)).save({ useObjectStreams });
    await input.setInputFiles({ name: "12th.pdf", mimeType: "application/pdf", buffer: Buffer.from(again) });
    await holder.getByRole("checkbox").check();
    await startCheck();
    await expect(holder.getByRole("alert").filter({ hasText: "Document check" })).toContainText(CHANGED);
  }
  expect(consoleErrors).toEqual([]);
});

test("TE-52 a document with another name is marked on this device", async () => {
  const warning = holder.getByText("The name does not match", { exact: true });
  const add = async (tab: string, file: string, input: string) => {
    await holder.goto("/wallet/document");
    await unlock(holder);
    await holder.getByRole("tab", { name: tab }).click();
    await holder.getByLabel(input).setInputFiles(`public/demo/${file}`);
    await holder.getByRole("checkbox").check();
    await holder.getByRole("button", { name: "Check document" }).click();
  };
  const yes = async () => {
    await holder.getByRole("button", { name: "Yes, it is mine" }).click();
    await expect(holder.getByRole("heading", { name: "Signature verified" })).toBeVisible();
  };
  // The Aadhaar of TE-24 is of Demo Holder One. The degree prints the name in another case.
  await add("Other document", "locker-degree.pdf", "Signed PDF or picture");
  await expect(holder.getByRole("dialog")).toContainText(/Name on the document: Demo Holder One/i);
  await expect(warning).toHaveCount(0);
  await holder.getByRole("button", { name: "No", exact: true }).click();

  await add("Marksheet", "marksheet-good.pdf", "Signed PDF or picture");
  await expect(holder.getByRole("dialog")).toContainText("The name does not match");
  await recordForms();
  await yes();
  await expect(warning).toBeVisible();
  // The comparison stays here: the bridge gets the proof, the consent and the file.
  const [form] = await recordedForms();
  expect(form!.map(([key]) => key)).toEqual(["proof", "consent", "file"]);
  await holder.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  await expect(holder.getByText("Name not matched").first()).toBeVisible();
  await holder.getByRole("heading", { name: "Marksheet", exact: true }).first().click();
  await expect(holder).toHaveURL(/\/wallet\/credentials\//);
  await expect(holder.getByText("Name not matched")).toBeVisible();
  await expect(holder.getByText(LABEL)).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
