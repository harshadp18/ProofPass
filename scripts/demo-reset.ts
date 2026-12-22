/**
 * Empties the local demo through the guarded reset routes (SPEC §9.20): offers and credentials at the
 * College, verification requests on the platform, attestations at the bridge. Keys, members, accounts
 * and audit logs stay. It works on localhost only and needs `pnpm dev` (or `dev:bridge`).
 *
 *   pnpm exec tsx scripts/demo-reset.ts [--college-only | --bridge-only]
 */
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const LOCAL_PLATFORM = 'http://localhost:3000';
export const LOCAL_ISSUER = 'http://localhost:3001';
export const LOCAL_BRIDGE = 'http://localhost:3005';

async function post(url: string, body: unknown, cookie = ''): Promise<Response> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { origin: new URL(url).origin, 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
  });
  if (res.status !== 204) throw new Error(`${new URL(url).pathname}: ${res.status}`);
  return res;
}

async function reset(origin: string, email: string, variable: string, path: string) {
  const password = process.env[variable];
  if (!password) throw new Error(`${variable} is not set`);
  const login = await post(`${origin}/api/v1/auth/login`, { email, password });
  const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
  await post(`${origin}${path}`, { confirm: 'RESET DEMO' }, cookie);
  console.log(`reset ${origin}`);
}

export const resetCollege = () =>
  reset(
    LOCAL_ISSUER,
    'college-admin@demo.proofpass',
    'SEED_ISSUER_ADMIN_PASSWORD',
    '/api/v1/internal/demo/reset',
  );
export const resetPlatform = () =>
  reset(
    LOCAL_PLATFORM,
    'admin@demo.proofpass',
    'SEED_PLATFORM_ADMIN_PASSWORD',
    '/api/v1/admin/demo/reset',
  );

export const resetBridge = () =>
  reset(
    LOCAL_BRIDGE,
    'bridge-admin@demo.proofpass',
    'SEED_ISSUER_ADMIN_PASSWORD',
    '/api/v1/internal/demo/reset',
  );

async function main() {
  if (process.argv.includes('--bridge-only')) {
    process.loadEnvFile('.env.bridge');
    return resetBridge();
  }
  if (existsSync('.env')) process.loadEnvFile('.env');
  await resetCollege();
  if (!process.argv.includes('--college-only')) await resetPlatform();
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : 'Reset failed');
    process.exitCode = 1;
  });
