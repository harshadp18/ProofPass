/** Environment of the issuer app (SPEC §14). Never log a value from here. */
import { parseChainEnv } from "@proofpass/chain";
import { IssuerKindSchema } from "@proofpass/core/vct";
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

const Schema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]),
    PLATFORM_ORIGIN: origin,
    ISSUER_ORIGIN: origin,
    ISSUER_KIND: IssuerKindSchema,
    ISSUER_DISPLAY_NAME: z.string().min(1).max(120),
    DATABASE_URL_ISSUER: z.string().regex(/^postgres(ql)?:\/\//),
    SESSION_COOKIE_SECURE: flag("true"),
    CRON_SECRET: z.string().min(32),
    RATE_LIMIT_SECRET: base64Bytes32,
    DEMO_MODE: flag(),
    ISSUER_KEY_ENCRYPTION_KEY: base64Bytes32,
    ISSUER_CONTROLLER_PRIVATE_KEY: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
    STATUS_ANCHOR_REQUIRED: flag(),
    NEXT_PUBLIC_API_MOCK: flag(),
    /** Access code for a new admin account. Without it sign-up is closed. */
    ISSUER_SIGNUP_SECRET: blank(z.string().min(16).max(200).optional()),
    BRIDGE_NONCE_SECRET: blank(base64Bytes32.optional()),
    AADHAAR_TRUST_TEST_KEY: flag(),
    MARKSHEET_TRUST_DEMO_CA: flag(),
    VERCEL_ENV: z.string().optional(),
    MAX_PDF_BYTES: blank(z.coerce.number().int().min(1).max(5_000_000).default(5_000_000)),
  })
  .superRefine((v, ctx) => {
    const fail = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (v.NEXT_PUBLIC_API_MOCK && v.NODE_ENV === "production")
      fail("NEXT_PUBLIC_API_MOCK", "must be false in production");
    // A deployment that links to a developer machine opens somebody's local app instead (DV-63).
    for (const key of ["PLATFORM_ORIGIN", "ISSUER_ORIGIN"] as const)
      if (v.VERCEL_ENV && !isPublicOrigin(v[key])) fail(key, "must be a public https origin on Vercel");
    if (!v.DEMO_MODE && v.AADHAAR_TRUST_TEST_KEY)
      fail("AADHAAR_TRUST_TEST_KEY", "requires DEMO_MODE=true");
    if (!v.DEMO_MODE && v.MARKSHEET_TRUST_DEMO_CA)
      fail("MARKSHEET_TRUST_DEMO_CA", "requires DEMO_MODE=true");
    if (v.ISSUER_KIND === "BRIDGE" && !v.BRIDGE_NONCE_SECRET)
      fail("BRIDGE_NONCE_SECRET", "is required for the bridge");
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
