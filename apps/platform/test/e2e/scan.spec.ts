/**
 * TE-46 to TE-49 and TE-53 to TE-56: a picture without a signed QR code is read on the device and becomes an unverified
 * card, never a credential (DV-75). The pictures are drawn here; every person and number is invented.
 */
import { expect, test, type Page } from "@playwright/test";
import QRCode from "qrcode";
import { BRIDGE, PLATFORM } from "./env";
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
  await expect(holder.getByRole("button", { name: "Verify with the original PDF" })).toBeVisible();
  await expect(
    holder.getByText("DigiLocker → Issued Documents → open the document → Download PDF"),
  ).toBeVisible();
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

/** What a phone and a messenger do with a page. `degrees` clockwise; `table`: the page lies on one. */
async function photographed(
  lines: string[],
  o: { degrees?: number; table?: number; side?: number; type?: string; code?: string },
): Promise<Buffer> {
  const code = o.code ? await QRCode.toDataURL(o.code, { scale: 6 }) : null;
  const data = await holder.evaluate(
    async ([lines, o, code]) => {
      const page = document.createElement("canvas");
      page.width = 1240;
      page.height = 1754;
      const p = page.getContext("2d")!;
      p.fillStyle = "#fbfaf6";
      p.fillRect(0, 0, page.width, page.height);
      p.fillStyle = "#1a1a1a";
      p.font = "32px Arial";
      lines.forEach((line, i) => p.fillText(line, 90, 150 + i * 90));
      if (code) {
        const image = new Image();
        image.src = code;
        await image.decode();
        p.drawImage(image, 880, 1380);
      }
      const angle = ((o.degrees ?? 0) * Math.PI) / 180;
      const [sin, cos] = [Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle))];
      const room = 1 + (o.table ?? 0);
      const wide = (page.width * cos + page.height * sin) * room;
      const high = (page.width * sin + page.height * cos) * room;
      const scale = (o.side ?? 1600) / Math.max(wide, high);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(wide * scale);
      canvas.height = Math.round(high * scale);
      const c = canvas.getContext("2d")!;
      c.fillStyle = "#6b5a48";
      c.fillRect(0, 0, canvas.width, canvas.height);
      c.imageSmoothingQuality = "high";
      c.translate(canvas.width / 2, canvas.height / 2);
      c.rotate(angle);
      c.scale(scale, scale);
      c.drawImage(page, -page.width / 2, -page.height / 2);
      return canvas.toDataURL(o.type ?? "image/jpeg", 0.75).split(",")[1]!;
    },
    [lines, o, code] as const,
  );
  return Buffer.from(data, "base64");
}
/** The note of a camera that it was held sideways: orientation 6, a quarter turn clockwise. */
function withOrientation(jpeg: Buffer): Buffer {
  const tiff = Buffer.from("4d4d002a00000008000101120003000000010006000000000000", "hex");
  const body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, body.length + 2]);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}
const FULL = [
  ...MARKSHEET,
  "This statement was drawn for a test of the picture reader",
  "Every person and every number on this page is invented",
];
const box = (name: string) => holder.getByRole("textbox", { name, exact: true });

// One test for each photo, so that each has its own time limit.
for (const [name, mimeType, photo, camera] of [
  ["exif.jpg", "image/jpeg", { degrees: 270 }, true],
  ["sideways.jpg", "image/jpeg", { degrees: 90, table: 0.1 }],
  ["upside-down.jpg", "image/jpeg", { degrees: 180 }],
  ["IMG-20261224-WA0003.jpg", "image/jpeg", { degrees: 4, table: 0.4 }],
  ["large.jpg", "image/jpeg", { degrees: -3, table: 0.15, side: 4400 }],
  ["screenshot.png", "image/png", { type: "image/png" }],
  ["forwarded", "", { type: "image/webp", degrees: 1 }],
] as const)
  test(`TE-53 a photo is read however the phone was held: ${name}`, async () => {
    const picture = await photographed(FULL, photo);
    await openDocuments();
    await input().setInputFiles({ name, mimeType, buffer: camera ? withOrientation(picture) : picture });
    await expect(label()).toBeVisible();
    await expect(holder.getByRole("heading", { name: "Class 12 marksheet" })).toBeVisible();
    for (const [field, value] of [
      ["Name", "Example Holder"],
      ["Year", "2025"],
      ["Result", "PASS"],
      ["Percentage or CGPA", "81.50%"],
    ] as const)
      await expect(box(field)).toHaveValue(value);
    nothingSent("Example Holder", "81.50");
    expect(consoleErrors).toEqual([]);
  });

test("TE-54 a page that is not recognised is a card too, and a HEIC picture gets a hint", async () => {
  // A page of words without a heading that we know, with a code that nobody here can check.
  await openDocuments();
  const words = [
    "Some words that a reader can see on this page",
    "and more words in the second line of the paper",
    "but no heading of a document that we know",
  ];
  const buffer = await photographed(words, { code: "https://example.org/never-opened" });
  await input().setInputFiles({ name: "page.jpg", mimeType: "image/jpeg", buffer });
  await expect(label()).toBeVisible();
  await expect(holder.getByRole("heading", { name: "Marksheet", exact: true })).toBeVisible();
  await expect(box("Name")).toHaveValue("");
  await expect(holder.getByText("This code can be checked in the DigiLocker app")).toBeVisible();
  await expect(holder.getByRole("button", { name: "Save unverified card" })).toBeDisabled();
  expect(holder.url()).toBe(`${PLATFORM}/wallet/document`);
  nothingSent("never-opened");

  await openDocuments();
  await input().setInputFiles({
    name: "IMG_0001.HEIC",
    mimeType: "image/heic",
    buffer: Buffer.from("\0\0\0\x18ftypheic\0\0\0\0mif1heic", "latin1"),
  });
  await expect(holder.getByText("Save it as JPEG and try again.")).toBeVisible();
  await expect(holder.getByText("IMAGE_HEIC", { exact: true })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

/** Chooses the original on the card, and answers what every PDF asks. */
async function verifyCard(type: string, file: string): Promise<void> {
  await holder.goto("/wallet");
  await unlock(holder);
  await holder.getByLabel(`Original PDF of ${type}`).first().setInputFiles(file);
  await expect(holder).toHaveURL(`${PLATFORM}/wallet/document`);
  await expect(holder.getByText("Original PDF for your picture card")).toBeVisible();
  await holder.getByRole("checkbox").check();
  await holder.getByRole("button", { name: "Check document" }).click();
  await holder.getByRole("button", { name: "Yes, it is mine" }).click();
}
const pictureCards = () =>
  holder.getByRole("region", { name: "Scanned images" }).getByRole("heading", { level: 3 });

test("TE-55 the PDF of someone else is not the document of the card, and both are kept", async () => {
  await holder.goto("/wallet");
  await unlock(holder);
  const before = await pictureCards().count();
  expect(before).toBeGreaterThan(0);
  // The cards of TE-46 and TE-48 are of Example Holder, the PDF is of Demo Holder Two.
  await verifyCard("Class 12 marksheet", "public/demo/marksheet-good.pdf");
  await expect(holder.getByRole("heading", { name: "Signature verified" })).toBeVisible();
  await expect(holder.getByText("This PDF does not match the picture.")).toBeVisible();
  await holder.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  await expect(holder.getByText("01 Stored")).toBeVisible();
  await expect(pictureCards()).toHaveCount(before);
  expect(consoleErrors).toEqual([]);
});

test("TE-56 the original PDF replaces the card, and gives every value of the credential", async () => {
  await holder.goto("/wallet");
  await unlock(holder);
  const before = await pictureCards().count();
  await openDocuments();
  const lines = FULL.map((l) => l.replace("Example Holder", "Demo Holder Two").replace("81.50", "99.99"));
  await input().setInputFiles({
    name: "scan.jpg",
    mimeType: "image/jpeg",
    buffer: await photographed(lines, { degrees: 2, table: 0.1 }),
  });
  await expect(box("Name")).toHaveValue("Demo Holder Two");
  await expect(box("Percentage or CGPA")).toHaveValue("99.99%");
  await holder.getByRole("button", { name: "Save unverified card" }).click();
  await expect(pictureCards()).toHaveCount(before + 1);

  // A picture is no original, and a copy without a signature proves nothing: the card stays.
  await holder.getByLabel("Original PDF of Class 12 marksheet").first().setInputFiles("public/demo/marksheet-qr-link.png");
  await expect(holder.getByText("Use the signed PDF, exactly as you downloaded it.")).toBeVisible();
  await verifyCard("Class 12 marksheet", "public/demo/marksheet-unsigned.pdf");
  await expect(holder.getByText("This copy has no signature.")).toBeVisible();
  await expect(holder.getByRole("button", { name: "Add to my wallet" })).toHaveCount(0);

  requests.length = 0;
  await verifyCard("Class 12 marksheet", "public/demo/marksheet-good.pdf");
  await expect(holder.getByText("This PDF matches the picture.")).toBeVisible();
  // From the PDF, and nothing from the picture.
  await expect(holder.getByText("81.50%")).toBeVisible();
  await expect(holder.getByText("99.99")).toHaveCount(0);
  await holder.getByRole("button", { name: "Add to my wallet" }).click();
  await expect(holder).toHaveURL(`${PLATFORM}/wallet`);
  await expect(holder.getByText("02 Stored")).toBeVisible();
  await expect(pictureCards()).toHaveCount(before);
  const bridge = requests.filter((r) => r.url.startsWith(BRIDGE)).map((r) => new URL(r.url).pathname);
  expect(new Set(bridge)).toEqual(new Set(["/api/v1/attest/nonce", "/api/v1/attest/marksheet-pdf"]));
  for (const { body } of requests) expect(body).not.toContain("99.99");
  expect(consoleErrors).toEqual([]);
});
