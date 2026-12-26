/** Environment of the platform app (SPEC §14). Never log a value from here. */
import { parseChainEnv } from "@proofpass/chain";
import { assertP256PublicJwk, publicJwkFrom, type JWK } from "@proofpass/core";
import { z } from "zod";
import deployments from "../../../packages/contracts/deployments.json";

const flag = (fallback: "true" | "false" = "false") =>
  z.enum(["true", "false"]).default(fallback).transform((v) => v === "true");
const base64Bytes32 = z
  .string()
  .refine((v) => Buffer.from(v, "base64").length === 32, "must be base64 of 32 bytes");
const origin = z.string().refine((v) => {
  try {
    return new URL(v).origin === v;
  } catch {
    return false;
  }
}, "must be an origin without a trailing slash");
const isPublicOrigin = (v: string) =>
  v.startsWith("https://") && !/^(?:localhost|127\.|\[)/.test(new URL(v).hostname);
/** `KEY=` in an env file means "not set". */
const blank = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema);

const privateJwk = z.string().transform((v, ctx): JWK => {
  try {
    const jwk = JSON.parse(v) as JWK;
    assertP256PublicJwk(publicJwkFrom(jwk));
    if (typeof jwk.d === "string") return jwk;
  } catch {
    // The parser's message could quote the value.
  }
  ctx.addIssue({ code: "custom", message: "must be a P-256 private JWK as one-line JSON" });
  return z.NEVER;
});

const Schema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]),
    PLATFORM_ORIGIN: origin,
    /** Space-separated; every issuer the wallet may call (CSP `connect-src`). */
    ISSUER_ORIGINS: z
      .string()
      .transform((v) => v.split(/\s+/).filter(Boolean))
      .pipe(z.array(origin).min(1)),
    DATABASE_URL_PLATFORM: z.string().regex(/^postgres(ql)?:\/\//),
    SESSION_COOKIE_SECURE: flag("true"),
    CRON_SECRET: z.string().min(32),
    RATE_LIMIT_SECRET: base64Bytes32,
    DEMO_MODE: flag(),
    PLATFORM_ADMIN_PRIVATE_KEY: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
    /** Signs receipts (§5.15). Its public part is pinned in the extension. */
    PLATFORM_RECEIPT_PRIVATE_JWK: privateJwk,
    CHAIN_CACHE_SECONDS: blank(z.coerce.number().int().min(0).max(300).default(30)),
    STATUS_CACHE_SECONDS: blank(z.coerce.number().int().min(0).max(300).default(0)),
    STATUS_ANCHOR_REQUIRED: flag(),
    ALLOW_INSECURE_LOCALHOST: flag(),
    NEXT_PUBLIC_PLATFORM_ORIGIN: origin,
    NEXT_PUBLIC_API_MOCK: flag(),
    NEXT_PUBLIC_E2E_HOOKS: flag(),
    NEXT_PUBLIC_DEMO_FIXTURES: flag(),
    NEXT_PUBLIC_BRIDGE_ORIGIN: blank(origin.optional()),
    /** Text recognition of pictures for unverified cards (DV-75). */
    NEXT_PUBLIC_IMAGE_SCAN_ENABLED: flag(),
    /** Encrypted copies of wallets on the server (DV-80). Off: the vault routes answer 404. */
    NEXT_PUBLIC_WALLET_SYNC_ENABLED: flag(),
    /** Must never change: every username is stored only as a hash with it. */
    VAULT_INDEX_SECRET: blank(base64Bytes32.optional()),
    /** The `/ext/*` routes stay closed without it. */
    EXTENSION_ID: blank(z.string().regex(/^[a-p]{32}$/).optional()),
    /** Access code for a new platform admin. Without it admin sign-up is closed. */
    ADMIN_SIGNUP_SECRET: blank(z.string().min(16).max(200).optional()),
    /** Demo website of a verifier; only a link on the issuer hub. */
    PARTNER_ORIGIN: blank(origin.optional()),
    VERCEL_ENV: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    const fail = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (v.NEXT_PUBLIC_API_MOCK && v.NODE_ENV === "production")
      fail("NEXT_PUBLIC_API_MOCK", "must be false in production");
    if (v.NEXT_PUBLIC_E2E_HOOKS && v.VERCEL_ENV)
      fail("NEXT_PUBLIC_E2E_HOOKS", "must be false on Vercel");
    // A deployment that links to a developer machine opens somebody's local app instead (DV-63).
    for (const [key, value] of [
      ["PLATFORM_ORIGIN", v.PLATFORM_ORIGIN],
      ["PARTNER_ORIGIN", v.PARTNER_ORIGIN],
      ...v.ISSUER_ORIGINS.map((o) => ["ISSUER_ORIGINS", o]),
    ] as [string, string | undefined][])
      if (v.VERCEL_ENV && value && !isPublicOrigin(value))
        fail(key, "must be a public https origin on Vercel");
    if (v.NEXT_PUBLIC_DEMO_FIXTURES && !v.DEMO_MODE)
      fail("NEXT_PUBLIC_DEMO_FIXTURES", "requires DEMO_MODE=true");
    if (v.NEXT_PUBLIC_WALLET_SYNC_ENABLED && !v.VAULT_INDEX_SECRET)
      fail("VAULT_INDEX_SECRET", "is required by NEXT_PUBLIC_WALLET_SYNC_ENABLED=true");
    if (v.NEXT_PUBLIC_PLATFORM_ORIGIN !== v.PLATFORM_ORIGIN)
      fail("NEXT_PUBLIC_PLATFORM_ORIGIN", "must equal PLATFORM_ORIGIN");
    if (v.NEXT_PUBLIC_BRIDGE_ORIGIN && !v.ISSUER_ORIGINS.includes(v.NEXT_PUBLIC_BRIDGE_ORIGIN))
      fail("NEXT_PUBLIC_BRIDGE_ORIGIN", "must be one of ISSUER_ORIGINS");
  });

function load() {
  const parsed = Schema.safeParse(process.env);
  if (!parsed.success) {
    // Names and rules only: an invalid value may be a secret.
    const list = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${list}`);
  }
  const chain = parseChainEnv(process.env);
  if (
    chain.chainId === 84532 &&
    chain.registryAddress.toLowerCase() !== deployments.address.toLowerCase()
  )
    throw new Error("REGISTRY_ADDRESS does not equal packages/contracts/deployments.json");
  return { ...parsed.data, chain };
}

export type Env = ReturnType<typeof load>;
let cached: Env | undefined;

/** Read on first use, so `next build` needs no secrets. `instrumentation.ts` calls it at startup. */
export const env = (): Env => (cached ??= load());

/** Tests only. */
export const resetEnv = () => {
  cached = undefined;
};
