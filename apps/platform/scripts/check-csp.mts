/**
 * Opens every route of the four apps and reports blocked content, console errors and links to local addresses.
 *   node --env-file=<files with SEED_*> --import tsx scripts/check-csp.mts <platform> <college> <bridge> <partner>
 * Without passwords only the public pages are opened. It creates one local wallet and changes nothing on a server.
 */
import { chromium, type Page } from "@playwright/test";

const [platform, college, bridge, partner] = process.argv.slice(2);
if (!platform) throw new Error("Usage: check-csp.mts <platform> [college] [bridge] [partner]");
const problems: string[] = [];
let visited = 0;

async function newPage(): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  page.setDefaultTimeout(30_000);
  const report = (text: string) => problems.push(`${new URL(page.url()).pathname}: ${text.slice(0, 300)}`);
  page.on("console", (m) => {
    // Pages ask for the session; 401 is the answer for "signed out". Unknown ids in the list are 404.
    if (m.type() === "error" && !/status of (401|404)/.test(m.text())) report(m.text());
  });
  page.on("pageerror", (e) => report(e.message));
  page.on("worker", (w) => console.log(`  worker ${new URL(w.url()).pathname}`));
  return page;
}

async function visit(page: Page, origin: string, paths: string[]): Promise<void> {
  for (const path of paths) {
    const res = await page.goto(origin + path, { waitUntil: "load" });
    await page.waitForTimeout(700);
    const headers = res!.headers();
    const policy = headers["content-security-policy"] ?? "";
    if (!/'nonce-/.test(policy) || /unsafe-eval/.test(policy)) problems.push(`${path}: policy missing or weak`);
    // A deployed page must never send people to an app on their own computer.
    if (origin.startsWith("https:") && /localhost|127\.0\.0\.1/.test(await page.content()))
      problems.push(`${origin}${path}: names a local address`);
    visited++;
  }
}

async function signIn(page: Page, origin: string, path: string, email: string, password: string) {
  await page.goto(origin + path);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.endsWith("/login"));
}

const browser = await chromium.launch();
const env = process.env;
const jobs: Promise<void>[] = [];

jobs.push(
  (async () => {
    const page = await newPage();
    await visit(page, platform, ["/", "/offline", "/login", "/issuer", "/verify/login", "/admin/login", "/admin/signup", "/verify/signup", "/wallet/unlock", "/wallet/setup?mode=login", "/wallet/setup?mode=signup"]);
    await page.getByLabel("Username").fill("check");
    await page.getByLabel("Passphrase", { exact: true }).fill("correct horse orbit lantern");
    await page.getByLabel(/Repeat passphrase|Repeat/).fill("correct horse orbit lantern");
    await page.getByRole("button", { name: "Create wallet" }).click();
    await page.waitForURL(`${platform}/wallet`);
    // Moves inside the app keep the wallet unlocked.
    await page.getByRole("link", { name: "Activity" }).last().click();
    await page.waitForURL(/activity/);
    await page.goBack();
    await page.getByRole("link", { name: "Add a document" }).click();
    await page.getByRole("radio", { name: "Upload" }).or(page.getByRole("button", { name: "Upload", exact: true })).or(page.getByRole("tab", { name: "Upload" })).first().click();
    await page.locator('input[type="file"]').first().setInputFiles("public/demo/aadhaar-letter.pdf");
    await page.getByRole("button", { name: /Check document|Check and add|Agree|Continue/ }).first().waitFor({ timeout: 60_000 });
    console.log("  Aadhaar PDF read in the browser");
    await visit(page, platform, ["/wallet/unlock", "/wallet/scan", "/wallet/settings", "/wallet/ext-done", "/wallet/offer", "/wallet/paper"]);
  })(),
);
if (env.SEED_VERIFIER_PASSWORD)
  jobs.push(
    (async () => {
      const page = await newPage();
      await signIn(page, platform, "/verify/login", "recruiter@demo.proofpass", env.SEED_VERIFIER_PASSWORD!);
      await visit(page, platform, ["/verify", "/verify/api-keys", "/verify/history", "/verify/domain"]);
    })(),
  );
if (env.SEED_PLATFORM_ADMIN_PASSWORD)
  jobs.push(
    (async () => {
      const page = await newPage();
      await signIn(page, platform, "/admin/login", "admin@demo.proofpass", env.SEED_PLATFORM_ADMIN_PASSWORD!);
      await visit(page, platform, ["/admin", "/admin/issuers/new"]);
    })(),
  );
for (const [origin, email, password] of [
  [college, "college-admin@demo.proofpass", env.SEED_ISSUER_ADMIN_PASSWORD],
  [bridge, "bridge-admin@demo.proofpass", env.BRIDGE_ADMIN_PASSWORD],
] as const)
  if (origin)
    jobs.push(
      (async () => {
        const page = await newPage();
        await visit(page, origin, ["/login", "/signup"]);
        if (!password) return;
        await signIn(page, origin, "/login", email, password);
        await visit(page, origin, email.startsWith("college") ? ["/", "/issue"] : ["/"]);
        const first = page.locator('a[href^="/credentials/"]').first();
        if (await first.count()) {
          await first.click();
          await page.waitForURL(/credentials/);
          await page.waitForTimeout(700);
        }
      })(),
    );
if (partner) jobs.push((async () => visit(await newPage(), partner, ["/"]))());

const failed = (await Promise.allSettled(jobs)).filter((r) => r.status === "rejected");
for (const f of failed) problems.push(String((f as PromiseRejectedResult).reason).slice(0, 600));
await browser.close();
console.log(`${visited} pages opened, ${problems.length} problems`);
for (const p of [...new Set(problems)]) console.log(`- ${p}`);
process.exitCode = problems.length ? 1 : 0;
