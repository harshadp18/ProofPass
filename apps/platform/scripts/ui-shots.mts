/** Mock-mode screenshots of every built page (BUILD_PLAN §3.5). Usage: tsx scripts/ui-shots.mts <outDir> */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const out = resolve(process.argv[2] ?? '../../.ui-baseline/mock');
mkdirSync(out, { recursive: true });
const P = 'http://localhost:3000';
const I = 'http://localhost:3001';
const pages: Array<[string, string]> = [
  ['landing', `${P}/`],
  ['offline', `${P}/offline`],
  ['verify-login', `${P}/verify/login`],
  ['verify-signup', `${P}/verify/signup`],
  ['verify-domain', `${P}/verify/domain`],
  ['verify-new', `${P}/verify`],
  ['verify-request', `${P}/verify/requests/req-live-01`],
  ['verify-history', `${P}/verify/history`],
  ['verify-api-keys', `${P}/verify/api-keys`],
  ['admin-login', `${P}/admin/login`],
  ['admin', `${P}/admin`],
  ['admin-issuer-new', `${P}/admin/issuers/new`],
  ['issuer-login', `${I}/login`],
  ['issuer-home', `${I}/`],
  ['issuer-issue', `${I}/issue`],
  ['issuer-credential', `${I}/credentials/DCE25-001`],
  ['issuer-paper', `${I}/d/doc-dce-deg-2026`],
  ['wallet-setup', `${P}/wallet/setup`],
];
const wallet: Array<[string, string]> = [
  ['wallet-home', '/wallet'],
  ['wallet-credential', '/wallet/credentials/cred-dce-enrolment'],
  ['wallet-scan', '/wallet/scan'],
  ['wallet-consent', '/wallet/r/req-student-01'],
  ['wallet-activity', '/wallet/activity'],
  ['wallet-settings', '/wallet/settings'],
  ['wallet-paper', '/wallet/paper'],
  // Last: it leaves a pending offer in sessionStorage.
  ['wallet-offer', '/wallet/offer?mock=DEFAULT#o=offer-1&c=demo'],
];
const sizes = [
  ['desktop', 1440, 900],
  ['mobile', 390, 844],
] as const;
const PASS = 'correct horse orbit lantern';

const browser = await chromium.launch();
await Promise.all(
  sizes.map(async ([label, width, height]) => {
    const ctx = await browser.newContext({ viewport: { width, height } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(45_000);
    const shot = async (name: string) => {
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${out}/${name}-${label}.png`, fullPage: true });
    };
    for (const [name, url] of pages) {
      await page.goto(url, { waitUntil: 'load' });
      await shot(name);
    }
    await page.getByLabel('Username').fill('alex');
    await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
    await page.getByLabel('Repeat passphrase').fill(PASS);
    await page.getByRole('button', { name: 'Create wallet' }).click();
    await page.waitForURL('**/wallet');
    for (const [name, path] of wallet) {
      await page.goto('about:blank');
      await page.goto(P + path, { waitUntil: 'load' });
      await page.waitForURL('**/wallet/unlock**');
      if (name === 'wallet-home') await shot('wallet-unlock');
      await page.getByLabel('Username').fill('alex');
      await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
      await page.getByRole('button', { name: 'Unlock', exact: true }).click();
      await page.waitForURL((u) => !u.pathname.includes('/unlock'));
      await shot(name);
    }
    await ctx.close();
  }),
);
await browser.close();
console.log('done', out);
