/**
 * Production on Neon and Vercel (SPEC §15). The secrets are created on this computer, in
 * `%USERPROFILE%\.proofpass\prod`, and never printed. Needs `vercel login` and `neonctl auth`.
 *
 *   pnpm exec tsx scripts/prod.ts env      create the env files once; existing values are kept
 *   pnpm exec tsx scripts/prod.ts db       create roles, schemas and the bridge database; safe to repeat
 *   pnpm exec tsx scripts/prod.ts push     send the runtime variables to Vercel
 *   pnpm exec tsx scripts/prod.ts deploy [app...]   deploy the committed files (HEAD)
 */
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { generateP256, publicJwkFrom } from '../packages/core/src';
import './neon-dns.mjs';

const NEON_PROJECT = 'soft-cloud-85482695';
const VERCEL_TEAM = 'team_uNXwZVrW7G7Z9GyuhWvu6a49';
const APPS = {
  platform: { project: 'proofpass-platform', id: 'prj_mi7LdcXpQOIEEHIXRXM3pASXP4SZ' },
  college: { project: 'proofpass-college-demo', id: 'prj_XdMTzJvSFrMeIoLlwAxjf3Sy8O4w' },
  bridge: { project: 'proofpass-bridge', id: 'prj_zWGIeJkjO9rlLdYF9AqV41CyOC0F' },
  partner: { project: 'democinema-proofpass', id: 'prj_07wZ4elkoBzI799M1KzewIsvvQmO' },
} as const;
type App = keyof typeof APPS;
type Vars = Record<string, string>;
const NAMES = Object.keys(APPS) as App[];
const originOf = (app: App) => `https://${APPS[app].project}.vercel.app`;

const ROOT = resolve(import.meta.dirname, '..');
const DIR = join(homedir(), '.proofpass', 'prod');
const fileOf = (app: string) => join(DIR, `${app}.env`);
const read = (path: string): Vars =>
  existsSync(path) ? (parseEnv(readFileSync(path, 'utf8')) as Vars) : {};

const base64 = () => randomBytes(32).toString('base64');
const token = () => randomBytes(32).toString('base64url');
const password = () => randomBytes(15).toString('base64url');

/** Keeps a value that exists already: a second run must not replace a key. */
function save(app: string, wanted: Record<string, string | (() => string)>): Vars {
  const old = read(fileOf(app));
  const vars: Vars = {};
  for (const [name, value] of Object.entries(wanted))
    vars[name] = typeof value === 'string' ? value : (old[name] ?? value());
  const text = Object.entries(vars).map(([k, v]) => `${k}='${v}'\n`);
  writeFileSync(fileOf(app), text.join(''), { mode: 0o600 });
  return vars;
}

function neon(args: string[]): string {
  return execFileSync('npx', ['-y', 'neonctl@latest', ...args, '--project-id', NEON_PROJECT], {
    shell: true,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

async function createEnv() {
  mkdirSync(DIR, { recursive: true });
  const local = read(join(ROOT, '.env'));
  const roles = save('roles', {
    pp_migrator: token,
    pp_issuer: token,
    pp_platform: token,
    host: () =>
      new URL(
        neon([
          'connection-string',
          '--database-name',
          'proofpass',
          '--role-name',
          'proofpass_owner',
        ]),
      ).hostname,
  });
  /** Runtime uses the pooler; migrations need a direct connection. */
  const url = (role: 'pp_migrator' | 'pp_issuer' | 'pp_platform', database: string) => {
    const direct = roles.host!.replace('-pooler.', '.');
    const host = role === 'pp_migrator' ? direct : direct.replace('.', '-pooler.');
    return `postgres://${role}:${roles[role]}@${host}/${database}?sslmode=verify-full`;
  };
  /** The wallet accounts of the demo students; the platform and the college need the same value. */
  const { SEED_STUDENT_PASSWORD } = save('students', { SEED_STUDENT_PASSWORD: password });
  const students = { SEED_STUDENT_PASSWORD: SEED_STUDENT_PASSWORD! };
  const common = {
    NODE_ENV: 'production',
    PLATFORM_ORIGIN: originOf('platform'),
    SESSION_COOKIE_SECURE: 'true',
    CRON_SECRET: token,
    RATE_LIMIT_SECRET: base64,
    DEMO_MODE: 'true',
    CHAIN_ID: '84532',
    REGISTRY_ADDRESS: local.REGISTRY_ADDRESS!,
    RPC_URL_PRIMARY: local.RPC_URL_PRIMARY!,
    RPC_URL_SECONDARY: local.RPC_URL_SECONDARY!,
    STATUS_ANCHOR_REQUIRED: 'false',
    NEXT_PUBLIC_API_MOCK: 'false',
    NEXT_PUBLIC_TIER2_ENABLED: 'false',
  };
  const issuer = {
    ...common,
    ISSUER_KEY_ENCRYPTION_KEY: base64,
    ISSUER_CONTROLLER_PRIVATE_KEY: local.ISSUER_CONTROLLER_PRIVATE_KEY!,
    SEED_ISSUER_ADMIN_PASSWORD: password,
    ISSUER_SIGNUP_SECRET: password,
  };
  save('college', {
    ...issuer,
    ...students,
    ISSUER_ORIGIN: originOf('college'),
    ISSUER_KIND: 'COLLEGE',
    ISSUER_DISPLAY_NAME: 'Demo College of Engineering',
    DATABASE_URL_MIGRATOR: url('pp_migrator', 'proofpass'),
    DATABASE_URL_ISSUER: url('pp_issuer', 'proofpass'),
  });
  save('bridge', {
    ...issuer,
    ISSUER_ORIGIN: originOf('bridge'),
    ISSUER_KIND: 'BRIDGE',
    ISSUER_DISPLAY_NAME: 'ProofPass Document Bridge',
    DATABASE_URL_MIGRATOR: url('pp_migrator', 'proofpass_bridge'),
    DATABASE_URL_ISSUER: url('pp_issuer', 'proofpass_bridge'),
    BRIDGE_NONCE_SECRET: base64,
    AADHAAR_TRUST_TEST_KEY: 'true',
    MARKSHEET_TRUST_DEMO_CA: 'true',
    // Vercel takes at most 4.5 MB per request on the free plan (DV-45).
    MAX_PDF_BYTES: '4400000',
    VERCEL_SUPPORT_LARGE_REQUEST_BODY: '0',
  });
  const receiptJwk = JSON.stringify((await generateP256()).privateJwk);
  const platform = save('platform', {
    ...common,
    NEXT_PUBLIC_PLATFORM_ORIGIN: originOf('platform'),
    ISSUER_ORIGINS: `${originOf('college')} ${originOf('bridge')}`,
    NEXT_PUBLIC_BRIDGE_ORIGIN: originOf('bridge'),
    NEXT_PUBLIC_DEMO_FIXTURES: 'true',
    NEXT_PUBLIC_IMAGE_SCAN_ENABLED: 'true',
    // Kept once it is there: switched on by hand in the file (DV-80).
    NEXT_PUBLIC_WALLET_SYNC_ENABLED: () => 'false',
    // Must never change: every synced wallet is found with it.
    VAULT_INDEX_SECRET: base64,
    NEXT_PUBLIC_E2E_HOOKS: 'false',
    ALLOW_INSECURE_LOCALHOST: 'false',
    CHAIN_CACHE_SECONDS: '30',
    STATUS_CACHE_SECONDS: '0',
    DATABASE_URL_MIGRATOR: url('pp_migrator', 'proofpass'),
    DATABASE_URL_PLATFORM: url('pp_platform', 'proofpass'),
    PLATFORM_ADMIN_PRIVATE_KEY: local.PLATFORM_ADMIN_PRIVATE_KEY!,
    PLATFORM_RECEIPT_PRIVATE_JWK: () => receiptJwk,
    EXTENSION_ID: local.EXTENSION_ID!,
    PARTNER_ORIGIN: originOf('partner'),
    ADMIN_SIGNUP_SECRET: password,
    SEED_PLATFORM_ADMIN_PASSWORD: password,
    SEED_VERIFIER_PASSWORD: password,
    ...students,
    SEED_PARTNER_DOMAIN: new URL(originOf('partner')).host,
    SEED_PARTNER_API_KEY: () => `pp_sk_${token()}`,
  });
  save('partner', {
    PLATFORM_ORIGIN: originOf('platform'),
    PARTNER_API_KEY: platform.SEED_PARTNER_API_KEY!,
    PARTNER_POLICY_ID: 'age-over-18',
    PARTNER_RESULT_SECRET: base64,
  });
  const receipt = publicJwkFrom(JSON.parse(platform.PLATFORM_RECEIPT_PRIVATE_JWK!));
  save('extension', {
    EXT_PLATFORM_ORIGIN: originOf('platform'),
    EXT_RECEIPT_PUBLIC_JWK: JSON.stringify(receipt),
  });
  console.log(`Environment files are in ${DIR}`);
}

/** The statements of `db-init*.sql`, with the generated passwords and the roles of Neon. */
async function createDatabases() {
  const roles = read(fileOf('roles'));
  const sqlFile = (name: string) => readFileSync(join(ROOT, 'scripts', name), 'utf8');
  const require = createRequire(join(ROOT, 'apps/platform/package.json'));
  const postgres = require('postgres') as typeof import('postgres');
  const owner = neon([
    'connection-string',
    '--database-name',
    'proofpass',
    '--role-name',
    'proofpass_owner',
  ]);
  /** Does nothing when `issuer` exists: that database is set up already. */
  const run = async (database: string, statements: string[]) => {
    const url = new URL(owner);
    url.pathname = `/${database}`;
    url.search = '?sslmode=verify-full';
    const sql = postgres(url.href, { max: 1, onnotice: () => {} });
    try {
      const [done] = await sql`SELECT 1 FROM pg_namespace WHERE nspname = 'issuer'`;
      if (!done) for (const s of statements) await sql.unsafe(s);
    } finally {
      await sql.end();
    }
  };
  const main = sqlFile('db-init.sql').replace(
    /CREATE ROLE (\w+)(\s+)LOGIN PASSWORD '[^']*';/g,
    (_all, role: string) => `CREATE ROLE ${role} LOGIN PASSWORD '${roles[role]}';`,
  );
  // On Neon the owner is no superuser: it must be a member of the role that owns the schemas.
  const withMember = main.replace(
    'CREATE SCHEMA issuer',
    'GRANT pp_migrator TO CURRENT_USER;\n\nCREATE SCHEMA issuer',
  );
  await run('proofpass', [withMember, 'CREATE DATABASE proofpass_bridge']);
  const bridge = sqlFile('db-init-issuers.sql').split(/^\\connect (\w+)$/m);
  await run('proofpass_bridge', [
    bridge[bridge.indexOf('proofpass_bridge') + 1]!,
    'GRANT CREATE ON DATABASE proofpass_bridge TO pp_migrator',
  ]);
  console.log('Roles, schemas and the bridge database are ready');
}

/** Only for commands on this computer (SPEC §14). */
const isLocalOnly = (name: string) =>
  name === 'NODE_ENV' || name === 'DATABASE_URL_MIGRATOR' || name.startsWith('SEED_');
const isSecret = (name: string) => /KEY|SECRET|DATABASE_URL|RPC_URL|_JWK/.test(name);

function vercel(args: string[], input?: string, options: { cwd?: string; env?: Vars } = {}) {
  return new Promise<string>((done, fail) => {
    const child = spawn('vercel', args, {
      shell: true,
      cwd: options.cwd ?? ROOT,
      env: { ...process.env, ...options.env },
    });
    let out = '';
    child.stdout.on('data', (d: Buffer) => (out += d));
    child.stderr.on('data', (d: Buffer) => (out += d));
    child.on('close', (code) => (code === 0 ? done(out) : fail(new Error(out.slice(-3000)))));
    child.stdin.end(input);
  });
}

async function push() {
  await Promise.all(
    NAMES.map(async (app) => {
      const vars = Object.entries(read(fileOf(app))).filter(([name]) => !isLocalOnly(name));
      const path = `/v10/projects/${APPS[app].id}/env?upsert=true`;
      // One request per variable: the CLI refuses a JSON array.
      for (const [key, value] of vars) {
        const type = isSecret(key) ? 'sensitive' : 'plain';
        const body = JSON.stringify({ key, value, type, target: ['production'] });
        await vercel(['api', `"${path}"`, '-X', 'POST', '--input', '-', '--silent'], body).catch(
          () => {
            throw new Error(`${app}: ${key} was not saved`);
          },
        );
      }
      console.log(`${app}: ${vars.length} variables`);
    }),
  );
}

/** Deploys an export of HEAD, so no local file (an .env, a screenshot) can be uploaded. */
async function deploy(apps: App[]) {
  const dir = mkdtempSync(join(tmpdir(), 'proofpass-deploy-'));
  try {
    const tar = join(dir, 'head.tar');
    execFileSync('git', ['archive', '--output', tar, 'HEAD'], { cwd: ROOT });
    execFileSync('tar', ['-xf', 'head.tar'], { cwd: dir });
    rmSync(tar);
    for (const app of apps) {
      const env = { VERCEL_ORG_ID: VERCEL_TEAM, VERCEL_PROJECT_ID: APPS[app].id };
      await vercel(['deploy', '--prod', '--yes'], undefined, { cwd: dir, env });
      console.log(`${app}: deployed to ${originOf(app)}`);
    }
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    } catch {
      console.log(`Delete ${dir} by hand: a program still uses it`);
    }
  }
}

const [command, ...rest] = process.argv.slice(2);
const steps: Record<string, () => Promise<void>> = {
  env: createEnv,
  db: createDatabases,
  push,
  deploy: () => {
    const unknown = rest.find((a) => !(a in APPS));
    if (unknown) throw new Error(`Unknown app: ${unknown}`);
    return deploy(rest.length ? (rest as App[]) : NAMES);
  },
};
const step = steps[command ?? ''];
if (!step) throw new Error('Use env, db, push or deploy');
step().catch((e: unknown) => {
  // A database or CLI error can quote a connection string.
  const text = e instanceof Error ? e.message : 'Failed';
  console.error(text.replace(/postgres(ql)?:\/\/\S+/g, '<database url>'));
  process.exitCode = 1;
});
