/**
 * End-to-end smoke test over HTTP (SPEC Phase 5 and Phase 9): issue, receive, verify, replay,
 * revoke. It revokes the credential that it issued. Passwords come from the environment.
 * With --local it starts only on an empty demo and leaves it empty again.
 *
 *   pnpm exec tsx scripts/smoke.ts --local
 *   pnpm exec tsx scripts/smoke.ts --platform <origin> --issuer <origin>
 */
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  b64uDecodeString,
  createPopJwt,
  createPresentation,
  generateP256,
  VCT,
} from '../packages/core/src';
import { LOCAL_ISSUER, LOCAL_PLATFORM, resetCollege, resetPlatform } from './demo-reset';

const { values } = parseArgs({
  options: {
    local: { type: 'boolean', default: false },
    platform: { type: 'string' },
    issuer: { type: 'string' },
  },
});
if (existsSync('.env')) process.loadEnvFile('.env');
const PLATFORM = values.local ? LOCAL_PLATFORM : values.platform;
const ISSUER = values.local ? LOCAL_ISSUER : values.issuer;
if (!PLATFORM || !ISSUER) throw new Error('Use --local, or --platform and --issuer');

const password = (name: string): string => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
};
const now = () => Math.floor(Date.now() / 1000);

interface Options {
  body?: unknown;
  cookie?: string;
  origin?: string;
  headers?: Record<string, string>;
}
async function api(url: string, o: Options = {}): Promise<Response> {
  return fetch(url, {
    method: o.body === undefined ? 'GET' : 'POST',
    headers: {
      origin: o.origin ?? new URL(url).origin,
      ...(o.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(o.cookie ? { cookie: o.cookie } : {}),
      ...o.headers,
    },
    body: o.body === undefined ? undefined : JSON.stringify(o.body),
  });
}
async function json<T>(url: string, o?: Options): Promise<T> {
  const res = await api(url, o);
  if (!res.ok) {
    const code = ((await res.json().catch(() => null)) as { error?: { code?: string } } | null)
      ?.error?.code;
    throw new Error(`${new URL(url).pathname}: ${res.status} ${code ?? ''}`);
  }
  return (await res.json()) as T;
}
async function login(origin: string, email: string, variable: string): Promise<string> {
  const res = await api(`${origin}/api/v1/auth/login`, {
    body: { email, password: password(variable) },
  });
  if (res.status !== 204) throw new Error(`login ${email}: ${res.status}`);
  return res.headers.get('set-cookie')!.split(';')[0]!;
}

/** Set once the demo was seen empty: only then may the end of the run empty it. */
let started = false;
async function main() {
  // The college issues an invite link.
  const admin = await login(ISSUER!, 'college-admin@demo.proofpass', 'SEED_ISSUER_ADMIN_PASSWORD');
  if (values.local) {
    const list = await json<{ items: unknown[] }>(`${ISSUER}/api/v1/credentials`, { cookie: admin });
    if (list.items.length)
      throw new Error('The demo holds credentials. Run scripts/demo-reset.ts first.');
    started = true;
  }
  const { members } = await json<{ members: { id: string }[] }>(
    `${ISSUER}/api/v1/members?q=DEMO-001`,
    { cookie: admin },
  );
  const offer = await json<{ credentialId: string; offerUrl: string }>(`${ISSUER}/api/v1/offers`, {
    cookie: admin,
    body: { memberId: members[0]!.id, vct: VCT.STUDENT_ENROLMENT, channel: 'DIGITAL' },
  });

  // The wallet opens it.
  const fragment = new URLSearchParams(new URL(offer.offerUrl).hash.slice(1));
  const { iss, offerId } = JSON.parse(b64uDecodeString(fragment.get('o')!)) as {
    iss: string;
    offerId: string;
  };
  const headers = { 'x-offer-code': fragment.get('c')! };
  const holder = (await generateP256()).privateJwk;
  const offerApi = <T>(step: string, body: unknown) =>
    json<T>(`${iss}/api/v1/offers/${offerId}/${step}`, { origin: PLATFORM, headers, body });
  await offerApi('preview', {});
  const { cNonce } = await offerApi<{ cNonce: string }>('nonce', {});
  const proof = await createPopJwt({
    holderPrivateJwk: holder,
    audience: iss,
    nonce: cNonce,
    now: now(),
  });
  const { credential } = await offerApi<{ credential: string }>('redeem', { proof });

  // The recruiter asks, the wallet answers.
  const recruiter = await login(PLATFORM!, 'recruiter@demo.proofpass', 'SEED_VERIFIER_PASSWORD');
  const ask = async () => {
    const { requestId } = await json<{ requestId: string }>(
      `${PLATFORM}/api/v1/verifier/requests`,
      { cookie: recruiter, body: { policyId: 'student-discount', optionalClaims: [] } },
    );
    const request = await json<{ nonce: string; audience: string; requiredClaims: string[] }>(
      `${PLATFORM}/api/v1/requests/${requestId}`,
    );
    const presentation = await createPresentation({
      credential,
      disclose: request.requiredClaims,
      holderPrivateJwk: holder,
      audience: request.audience,
      nonce: request.nonce,
      now: now(),
    });
    return async () => {
      const res = await api(`${PLATFORM}/api/v1/requests/${requestId}/presentation`, {
        body: { presentation },
      });
      const body = (await res.json()) as {
        code?: string;
        outcome?: string;
        error?: { code: string };
      };
      return body.error?.code ?? (body.outcome === 'VERIFIED' ? 'VERIFIED' : body.code!);
    };
  };
  const expected = ['VERIFIED', 'REQUEST_ALREADY_USED', 'CREDENTIAL_REVOKED'];
  const actual: string[] = [];
  const report = (result: string) => {
    actual.push(result);
    console.log(result);
  };
  const first = await ask();
  report(await first());
  report(await first());

  // The college revokes; a new request must fail.
  await json(`${ISSUER}/api/v1/credentials/${offer.credentialId}/status`, {
    cookie: admin,
    body: { action: 'REVOKE', reason: 'OTHER' },
  });
  report(await (await ask())());
  if (actual.join() !== expected.join()) throw new Error(`expected ${expected.join(', ')}`);
}

async function cleanUp() {
  if (!started) return;
  await resetCollege();
  await resetPlatform();
}
main()
  .finally(cleanUp)
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : 'Smoke test failed');
    process.exitCode = 1;
  });
