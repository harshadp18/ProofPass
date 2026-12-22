/**
 * Builds the extension into `dist/` (SPEC §9.29.2). Reads EXT_PLATFORM_ORIGIN and EXT_RECEIPT_PUBLIC_JWK,
 * from the environment or the root .env; neither is secret.
 *
 *   node build.mjs [outDir]
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const rootEnv = resolve(here, '../../.env');
if (!process.env.EXT_PLATFORM_ORIGIN && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const origin = process.env.EXT_PLATFORM_ORIGIN ?? '';
if (!origin || new URL(origin).origin !== origin)
  throw new Error('EXT_PLATFORM_ORIGIN must be an origin without a trailing slash');
const { kty, crv, x, y, d } = JSON.parse(process.env.EXT_RECEIPT_PUBLIC_JWK || '{}');
if (d) throw new Error('EXT_RECEIPT_PUBLIC_JWK holds a private key. Use the public part only.');
if (kty !== 'EC' || crv !== 'P-256' || !x || !y)
  throw new Error('EXT_RECEIPT_PUBLIC_JWK must be a public P-256 JWK');
// The key id of a receipt is the RFC 7638 thumbprint of its key.
const kid = createHash('sha256').update(JSON.stringify({ crv, kty, x, y })).digest('base64url');

const out = resolve(here, process.argv[2] ?? 'dist');
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const common = { bundle: true, minify: true, target: 'chrome120', absWorkingDir: here };
await build({
  ...common,
  entryPoints: ['src/background/index.ts'],
  outfile: `${out}/background.js`,
  format: 'esm',
  define: {
    __PLATFORM_ORIGIN__: JSON.stringify(origin),
    __RECEIPT_PUBLIC_JWK__: JSON.stringify({ kty, crv, x, y, kid }),
  },
});
await build({
  ...common,
  entryPoints: ['src/content/index.ts'],
  outfile: `${out}/content.js`,
  format: 'iife',
});

await build({
  ...common,
  entryPoints: ['src/popup/index.ts'],
  outfile: `${out}/popup.js`,
  format: 'iife',
});

// The sites come from the list that the platform uses too.
const { outputFiles } = await build({
  ...common,
  stdin: { contents: "export * from '@proofpass/core/ext/sites'", resolveDir: here },
  format: 'esm',
  write: false,
});
const { EXT_SITES } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`
);
const sites = EXT_SITES.map((s) => `${s.origin}/*`);
const manifest = JSON.parse(await readFile(`${here}/manifest.template.json`, 'utf8'));
manifest.host_permissions = [`${origin}/*`, ...sites];
manifest.content_scripts[0].matches = sites;
await writeFile(`${out}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
await cp(`${here}/popup.html`, `${out}/popup.html`);
await cp(`${here}/icon-128.png`, `${out}/icon-128.png`);
console.log(`Built for ${origin} in ${out}`);
