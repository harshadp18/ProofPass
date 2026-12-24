/**
 * TE-46 to TE-49: a picture without a signed QR code is read on the device and becomes an unverified
 * card, never a credential (DV-75). The pictures are drawn here; every person and number is invented.
 */
import { expect, test, type Page } from "@playwright/test";
import { PLATFORM } from "./env";
import { createWallet, openInWallet, openPage, signInVerifier, unlock } from "./helpers";

test.describe.configure({ mode: "serial" });

let holder: Page;
let verifier: Page;
const consoleErrors: string[] = [];
const requests: { url: string; body: string }[] = [];

test.beforeAll(async ({ browser }) => {
  holder = await openPage(browser, consoleErrors);
  verifier = await openPage(browser, consoleErrors);
  // The requests of the worker too: they belong to the context, not to the page.
  holder.context().on("request", (r) => {
    requests.push({ url: r.url(), body: r.postDataBuffer()?.toString("latin1") ?? "" });
  });
});
test.afterAll(async () => {
  for (const page of [holder, verifier]) await page.context().close();
});

const MARKSHEET = [
  "Demo State Board of Higher Secondary Education",
  "HIGHER SECONDARY CERTIFICATE EXAMINATION",
  "MARCH 2025",
  "STATEMENT OF MARKS",
  "Candidate's Full Name: Example Holder",
  "Percentage: 81.50",
  "Result: PASS",
];

/** Black text on paper, as a scan of a page. */
async function drawn(lines: string[], type = "image/png") {
  const data = await holder.evaluate(
    ([lines, type]) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1240;
      canvas.height = 200 + lines.length * 90;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#111";
      context.font = "32px Arial";
      lines.forEach((line, i) => context.fillText(line, 90, 130 + i * 90));
      return canvas.toDataURL(type, 0.9).split(",")[1]!;
    },
    [lines, type] as const,
  );
  return { name: "scan", mimeType: type, buffer: Buffer.from(data, "base64") };
}
async function openDocuments(tab = "Marksheet"): Promise<void> {
  await holder.goto("/wallet/document");
  await unlock(holder);
  await holder.getByRole("tab", { name: tab }).click();
  requests.length = 0;
}
const input = () => holder.getByLabel("Signed PDF or picture");
const label = () => holder.getByText("Scanned image, not verified").first();
/** Nothing of the picture left the browser, and nothing came from another host. */
function nothingSent(...texts: string[]): void {
  expect(requests.length).toBeGreaterThan(0);
  for (const { url, body } of requests) {
    if (/^https?:/.test(url)) expect(new URL(url).origin).toBe(PLATFORM);
    for (const text of texts) expect(decodeURIComponent(url) + body).not.toContain(text);
  }
}

test("TE-46 a picture of a marksheet becomes an unverified card on this device", async () => {
  await holder.goto("/wallet/document");
  await expect(holder.getByRole("heading", { name: "Create your wallet" })).toBeVisible();
  await createWallet(holder);
  await expect(holder.getByRole("heading", { name: "Add a document" })).toBeVisible();
  await openDocuments();
  await input().setInputFiles(await drawn(MARKSHEET));

  await expect(label()).toBeVisible();
  const field = (name: string) => holder.getByRole("textbox", { name, exact: true });
  await expect(holder.getByRole("heading", { name: "Class 12 marksheet" })).toBeVisible();
  for (const [name, value] of [
    ["Name", "Example Holder"],
    ["Year", "2025"],
    ["Result", "PASS"],
    ["Percentage or CGPA", "81.50%"],
  ] as const)
    await expect(field(name)).toHaveValue(value);
  await expect(field("Board")).toHaveValue(/Demo State Board/);
  await expect(holder.getByText("Signature verified")).toHaveCount(0);

  // The holder corrects a field. An identity number is hidden while it is typed.
  await field("Exam").fill("HSC ABCDE1234F 0000 1111 2222");
  await expect(field("Exam")).toHaveValue(/^HSC •{10} •{12}$/);
  await field("Exam").fill("HSC examination");
  await holder.getByRole("button", { name: "Save unverified card" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  nothingSent("Example Holder", "81.50", "PASS", "Demo State Board", "PNG");
  expect(requests.some((r) => r.url === `${PLATFORM}/ocr/worker.min.js`)).toBe(true);

  await expect(label()).toBeVisible();
  await expect(holder.getByText("HSC examination")).toBeVisible();
  // It is no credential, in the counter as in the list.
  await expect(holder.getByText("00 Stored")).toBeVisible();
  await expect(holder.getByText("No credentials yet", { exact: true })).toBeVisible();
  await holder.getByRole("button", { name: "Get the verified version" }).click();
  await expect(holder.getByText("Open DigiLocker and go to Issued Documents.")).toBeVisible();
  await holder.getByRole("button", { name: "Close" }).click();
  expect(consoleErrors).toEqual([]);
});

test("TE-47 the card can't answer a request", async () => {
  await signInVerifier(verifier);
  await verifier.getByRole("heading", { name: /class 12/i }).first().click();
  await verifier.getByRole("button", { name: "Create request" }).last().click();
  await expect(verifier.getByText("Waiting for a response…")).toBeVisible();
  const id = new URL(verifier.url()).pathname.split("/").pop()!;
  await holder.goto("/wallet");
  await unlock(holder);
  await expect(label()).toBeVisible();
  await openInWallet(holder, `${PLATFORM}/wallet/r/${id}`);
  await expect(holder.getByText("No matching credential")).toBeVisible();
  await expect(holder.getByText("Scanned image")).toHaveCount(0);
  await expect(holder.getByRole("button", { name: "Approve and share" })).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test("TE-48 identity numbers in a picture are never shown or saved", async () => {
  const numbers = /ABCDE1234F|0000 1111 2222|000011112222/;
  await openDocuments();
  // Beside the name, where the reader takes the rest of the line.
  await input().setInputFiles(
    await drawn([
      ...MARKSHEET.map((l) => (/Name/.test(l) ? `${l} ABCDE1234F` : l)),
      "Aadhaar No: 0000 1111 2222",
    ]),
  );
  await expect(label()).toBeVisible();
  const values = () =>
    holder.getByRole("textbox").evaluateAll((all) => all.map((e) => (e as HTMLInputElement).value).join("|"));
  expect(await values()).toContain("PASS");
  expect(await values()).not.toMatch(numbers);
  await holder.getByRole("button", { name: "Save unverified card" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  await expect(label()).toBeVisible();
  expect(await holder.locator("body").innerText()).not.toMatch(numbers);

  // An Aadhaar card without a readable code: no card at all.
  await openDocuments("Other document");
  await input().setInputFiles(
    await drawn(["Government of India", "Example Holder", "DOB: 01/01/2000", "MALE", "0000 1111 2222"], "image/jpeg"),
  );
  await expect(holder.getByText("Aadhaar QR code needed")).toBeVisible();
  await expect(holder.getByText("AADHAAR_NO_QR", { exact: true })).toBeVisible();
  await expect(holder.getByRole("button", { name: "Save unverified card" })).toHaveCount(0);
  nothingSent("Example Holder", "1111");
  expect(consoleErrors).toEqual([]);
});

test("TE-49 the text recognition has its own policy, and the pages keep theirs", async ({ request }) => {
  const policy = async (path: string) =>
    (await request.get(PLATFORM + path)).headers()["content-security-policy"];
  for (const file of ["worker.min.js", "core/tesseract-core-simd-lstm.wasm.js", "lang/eng.traineddata.gz"])
    expect(await policy(`/ocr/${file}`)).toBe("default-src 'self'; script-src 'self' 'wasm-unsafe-eval'");
  expect(await policy("/wallet/document")).not.toContain("wasm-unsafe-eval");
});
