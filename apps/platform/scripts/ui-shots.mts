/**
 * The M1 flow in a browser against `pnpm dev` (Base Sepolia), with a screenshot of every page at
 * both sizes (BUILD_PLAN §3.5). It sends no transaction. Prints no secret.
 *
 *   node --env-file=../../.env --import tsx scripts/ui-shots.mts [outDir]
 */
import { chromium, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const out = resolve(process.argv[2] ?? '../../.ui-baseline/live');
mkdirSync(out, { recursive: true });
const P = 'http://localhost:3000';
const I = 'http://localhost:3001';
const PASS = 'correct horse orbit lantern';
const env = (name: string) => process.env[name] ?? '';

const browser = await chromium.launch();
const problems: string[] = [];
async function open(): Promise<Page> {
  const page = await (
    await browser.newContext({ viewport: { width: 1440, height: 900 } })
  ).newPage();
  page.setDefaultTimeout(30_000);
  const note = (text: string) => {
    if (!/report.only/i.test(text)) problems.push(`${new URL(page.url()).pathname}: ${text}`);
  };
  page.on('console', (m) => m.type() === 'error' && note(m.text()));
  page.on('pageerror', (e) => note(e.message));
  return page;
}
async function shot(page: Page, name: string): Promise<void> {
  for (const [label, width, height] of [
    ['mobile', 390, 844],
    ['desktop', 1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/${name}-${label}.png`, fullPage: true });
  }
}
async function signIn(page: Page, url: string, email: string, password: string, done: string) {
  await page.goto(url);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: done, exact: true }).waitFor();
}
const step = (text: string) => console.log(`ok  ${text}`);

try {
  const [holder, issuer, verifier, admin] = await Promise.all([open(), open(), open(), open()]);

  const signedOut = async () => {
    for (const [name, url] of [
      ['landing', `${P}/`],
      ['offline', `${P}/offline`],
      ['verify-login', `${P}/verify/login`],
      ['admin-login', `${P}/admin/login`],
      ['verify-signup', `${P}/verify/signup`],
      ['issuer-paper', `${I}/d/none`],
      ['issuer-login', `${I}/login`],
    ] as const) {
      await admin.goto(url, { waitUntil: 'load' });
      await shot(admin, name);
    }
    const password = env('SEED_PLATFORM_ADMIN_PASSWORD');
    await signIn(admin, `${P}/admin/login`, 'admin@demo.proofpass', password, 'Approvals');
    await shot(admin, 'admin');
    await admin.getByRole('link', { name: '+ Register issuer' }).click();
    // Only the preview: registering would send a transaction.
    await admin.getByLabel('Issuer origin').fill(I);
    await admin.getByRole('button', { name: 'Fetch metadata' }).click();
    await admin.getByText(/Metadata found/).waitFor();
    await shot(admin, 'admin-issuer-new');
    step('admin: issuers, verifiers, metadata preview');
  };

  const flow = async () => {
    const issuerPassword = env('SEED_ISSUER_ADMIN_PASSWORD');
    await signIn(
      issuer, `${I}/login`, 'college-admin@demo.proofpass', issuerPassword, 'Credentials',
    );
    await issuer.getByRole('link', { name: '+ Issue new' }).click();
    await issuer.getByRole('radio', { name: /Demo Student 001/ }).check();
    await shot(issuer, 'issuer-issue');
    await issuer.getByRole('button', { name: 'Create invite link' }).click();
    const link = await issuer.locator('input[aria-label="Invite link"]').inputValue();
    step('college: invite link created');

    await holder.goto(link);
    await holder.getByRole('heading', { name: 'Create your wallet' }).waitFor();
    await shot(holder, 'wallet-setup');
    await holder.getByLabel('Username').fill('alex');
    await holder.getByLabel('Passphrase', { exact: true }).fill(PASS);
    await holder.getByLabel('Repeat passphrase').fill(PASS);
    await holder.getByRole('button', { name: 'Create wallet' }).click();
    await holder.getByText('Verified issuer').waitFor();
    await shot(holder, 'wallet-offer');
    await holder.getByRole('button', { name: 'Add to my wallet' }).click();
    await holder.getByRole('heading', { name: 'My credentials' }).waitFor();
    await shot(holder, 'wallet-home');
    await issuer.getByText('Added to wallet').waitFor();
    await shot(issuer, 'issuer-issued');
    step('wallet: created, credential received');

    const password = env('SEED_VERIFIER_PASSWORD');
    await signIn(verifier, `${P}/verify/login`, 'recruiter@demo.proofpass', password, 'New verification request');
    await shot(verifier, 'verify-new');
    const ask = async () => {
      await verifier.getByRole('heading', { name: 'Student discount eligibility' }).click();
      await verifier.getByRole('button', { name: 'Institution name' }).first().click();
      await verifier.getByRole('button', { name: 'Create request' }).last().click();
      await verifier.getByText('Waiting for a response…').waitFor();
      return `${P}/wallet/r/${new URL(verifier.url()).pathname.split('/').pop()}`;
    };
    const scan = async (request: string) => {
      await holder.getByRole('link', { name: 'Scan' }).first().click();
      await holder.getByText('Paste link').click();
      await holder.getByLabel('Paste the link').fill(request);
      await holder.getByRole('button', { name: 'Open', exact: true }).click();
      await holder.getByRole('button', { name: 'Approve and share' }).waitFor();
    };
    const first = await ask();
    await shot(verifier, 'verify-request');
    await scan(first);
    await shot(holder, 'wallet-consent');
    const sent = holder.waitForRequest((r) => r.url().endsWith('/presentation'));
    await holder.getByRole('button', { name: 'Approve and share' }).click();
    const proof = await sent;
    await holder.getByRole('heading', { name: 'Shared' }).waitFor();
    await verifier.getByText('VERIFIED', { exact: true }).first().waitFor();
    await shot(holder, 'wallet-result');
    await shot(verifier, 'verify-result');
    step('verifier: VERIFIED');

    const replay = await holder.context().request.post(proof.url(), {
      headers: { 'content-type': 'application/json', origin: P },
      data: proof.postData()!,
    });
    const { error } = (await replay.json()) as { error?: { code: string } };
    if (error?.code !== 'REQUEST_ALREADY_USED') throw new Error(`Replay: ${replay.status()}`);
    step(`replay: ${replay.status()} ${error.code}`);

    await issuer.getByRole('link', { name: 'Credentials', exact: true }).click();
    await issuer.getByRole('heading', { name: 'Credentials', exact: true }).waitFor();
    await issuer.getByRole('link', { name: /Demo Student 001/ }).first().waitFor();
    await shot(issuer, 'issuer-home');
    await issuer.getByRole('link', { name: /Demo Student 001/ }).first().click();
    const button = (name: string) => issuer.getByRole('button', { name, exact: true });
    await button('Suspend').click();
    await button('Reinstate').click();
    await button('Suspend').waitFor();
    await shot(issuer, 'issuer-credential');
    await button('Revoke').click();
    await issuer.getByLabel('Type REVOKE to confirm').fill('REVOKE');
    await issuer.getByRole('dialog').getByRole('button', { name: 'Revoke', exact: true }).click();
    await issuer.getByText('REVOKED', { exact: true }).waitFor();
    step('college: suspended, reinstated, revoked');

    await holder.getByRole('button', { name: 'Done' }).click();
    await verifier.getByRole('link', { name: /New request/ }).first().click();
    await scan(await ask());
    await holder.getByRole('button', { name: 'Approve and share' }).click();
    await verifier.getByText('REJECTED', { exact: true }).first().waitFor();
    await verifier.getByText(/revoked/i).first().waitFor();
    await shot(verifier, 'verify-rejected');
    step('verifier: REJECTED, revoked');

    await holder.getByRole('button', { name: 'Done' }).click();
    await holder.getByRole('link', { name: 'Activity' }).first().click();
    await holder.getByRole('heading', { name: 'Activity' }).first().waitFor();
    await shot(holder, 'wallet-activity');
    await holder.getByRole('link', { name: 'Scan' }).first().click();
    await shot(holder, 'wallet-scan');
    await holder.goto(`${P}/wallet`);
    await holder.getByRole('button', { name: 'Unlock', exact: true }).waitFor();
    await shot(holder, 'wallet-unlock');
    const unlock = async () => {
      await holder.getByLabel('Passphrase', { exact: true }).fill(PASS);
      await holder.getByRole('button', { name: 'Unlock', exact: true }).click();
    };
    await unlock();
    await holder.getByRole('link', { name: /Student enrolment/ }).first().click();
    await holder.waitForURL('**/wallet/credentials/**');
    await shot(holder, 'wallet-credential');
    await holder.goto(`${P}/wallet/settings`);
    await unlock();
    await holder.getByRole('heading', { name: 'Settings' }).first().waitFor();
    await shot(holder, 'wallet-settings');
    step('wallet: history, unlock, detail, settings');
  };

  await Promise.all([signedOut(), flow()]);
} catch (e) {
  for (const [i, c] of browser.contexts().entries())
    await c.pages()[0]?.screenshot({ path: `${out}/zz-failed-${i}.png` });
  console.error(e instanceof Error ? e.message.split('\n').slice(0, 4).join('\n') : 'failed');
  process.exitCode = 1;
}
console.log(problems.length ? `Console errors:\n${problems.join('\n')}` : 'No console errors.');
await browser.close();
