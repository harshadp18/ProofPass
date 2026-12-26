/** Environment of the E2E servers. The secrets are random and live only for one run. */
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { hardhatKey, receiptKey, TEST_BRIDGE_DB, testEnv, urlFor } from "../integration/test-env";

export const PLATFORM = process.env.E2E_PLATFORM ?? "http://localhost:3100";
export const ISSUER = process.env.E2E_ISSUER ?? "http://localhost:3101";
export const PARTNER = process.env.E2E_PARTNER ?? "http://localhost:3102";
export const BRIDGE = process.env.E2E_BRIDGE ?? "http://localhost:3105";
/** Relative to `apps/platform`. */
export const EXTENSION_DIR = process.env.E2E_EXTENSION_DIR ?? "../extension/dist-e2e";

/** Chrome derives the extension id from the public key in the manifest. */
function extensionId(): string {
  const { key } = JSON.parse(readFileSync("../extension/manifest.template.json", "utf8")) as {
    key: string;
  };
  const digest = createHash("sha256").update(Buffer.from(key, "base64")).digest("hex").slice(0, 32);
  return [...digest].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
}

/** Playwright loads this file in several processes; they inherit the first value. */
function shared(name: string, create: () => string): string {
  return (process.env[name] ??= create());
}
const hex = () => randomBytes(24).toString("hex");
const b64url = () => randomBytes(32).toString("base64url");
const b64 = () => randomBytes(32).toString("base64");

export const issuerPassword = () => shared("E2E_ISSUER_PASSWORD", hex);
export const verifierPassword = () => shared("E2E_VERIFIER_PASSWORD", hex);
/** Access code for new admins of the throw-away apps. */
export const accessCode = () => shared("E2E_ACCESS_CODE", hex);
/** The throw-away apps share passwords; the deployed ones do not. */
export const adminPassword = () => process.env.E2E_ADMIN_PASSWORD ?? verifierPassword();
export const bridgePassword = () => process.env.E2E_BRIDGE_PASSWORD ?? issuerPassword();
/** Of the wallet accounts of the demo students. */
export const studentPassword = () => shared("E2E_STUDENT_PASSWORD", hex);
export const partnerKey = () => shared("E2E_PARTNER_KEY", () => `pp_sk_${b64url()}`);
const receiptJwk = () => shared("E2E_RECEIPT_JWK", receiptKey);

function common(): Record<string, string> {
  const { CHAIN_ID, RPC_URL_PRIMARY, REGISTRY_ADDRESS } = testEnv();
  return {
    CHAIN_ID: CHAIN_ID!,
    RPC_URL_PRIMARY: RPC_URL_PRIMARY!,
    REGISTRY_ADDRESS: REGISTRY_ADDRESS!,
    PLATFORM_ORIGIN: PLATFORM,
    SESSION_COOKIE_SECURE: "false",
    CRON_SECRET: shared("E2E_CRON_SECRET", hex),
    RATE_LIMIT_SECRET: shared("E2E_RATE_LIMIT_SECRET", b64),
    DEMO_MODE: "true",
    NEXT_PUBLIC_API_MOCK: "false",
    NEXT_PUBLIC_TIER2_ENABLED: "false",
  };
}

export const platformEnv = (): Record<string, string> => ({
  ...common(),
  NEXT_PUBLIC_PLATFORM_ORIGIN: PLATFORM,
  NEXT_PUBLIC_E2E_HOOKS: "true",
  ISSUER_ORIGINS: `${ISSUER} ${BRIDGE}`,
  NEXT_PUBLIC_BRIDGE_ORIGIN: BRIDGE,
  NEXT_PUBLIC_DEMO_FIXTURES: "true",
  NEXT_PUBLIC_IMAGE_SCAN_ENABLED: "true",
  NEXT_PUBLIC_WALLET_SYNC_ENABLED: process.env.E2E_WALLET_SYNC === "true" ? "true" : "false",
  VAULT_INDEX_SECRET: shared("E2E_VAULT_INDEX_SECRET", b64),
  ADMIN_SIGNUP_SECRET: accessCode(),
  PARTNER_ORIGIN: PARTNER,
  PLATFORM_RECEIPT_PRIVATE_JWK: receiptJwk(),
  EXTENSION_ID: extensionId(),
  DATABASE_URL_PLATFORM: urlFor("pp_platform"),
  PLATFORM_ADMIN_PRIVATE_KEY: hardhatKey(0),
  CHAIN_CACHE_SECONDS: "0",
  STATUS_CACHE_SECONDS: "0",
  ALLOW_INSECURE_LOCALHOST: "true",
});

export const issuerEnv = (): Record<string, string> => ({
  ...common(),
  ISSUER_ORIGIN: ISSUER,
  ISSUER_KIND: "COLLEGE",
  ISSUER_DISPLAY_NAME: "Demo College of Engineering",
  DATABASE_URL_ISSUER: urlFor("pp_issuer"),
  ISSUER_SIGNUP_SECRET: accessCode(),
  ISSUER_KEY_ENCRYPTION_KEY: shared("E2E_ISSUER_KEY", b64),
  ISSUER_CONTROLLER_PRIVATE_KEY: hardhatKey(1),
});

export const bridgeEnv = (): Record<string, string> => ({
  ...common(),
  ISSUER_ORIGIN: BRIDGE,
  ISSUER_KIND: "BRIDGE",
  ISSUER_DISPLAY_NAME: "ProofPass Document Bridge",
  DATABASE_URL_ISSUER: urlFor("pp_issuer", TEST_BRIDGE_DB),
  ISSUER_SIGNUP_SECRET: accessCode(),
  ISSUER_KEY_ENCRYPTION_KEY: shared("E2E_BRIDGE_KEY", b64),
  ISSUER_CONTROLLER_PRIVATE_KEY: hardhatKey(1),
  BRIDGE_NONCE_SECRET: shared("E2E_BRIDGE_NONCE_SECRET", b64),
  AADHAAR_TRUST_TEST_KEY: "true",
  MARKSHEET_TRUST_DEMO_CA: "true",
});

export const partnerEnv = (): Record<string, string> => ({
  PLATFORM_ORIGIN: PLATFORM,
  PARTNER_API_KEY: partnerKey(),
  PARTNER_POLICY_ID: "age-over-18",
  PARTNER_RESULT_SECRET: shared("E2E_PARTNER_RESULT_SECRET", b64),
});

/** Build-time values of the extension: the public part of the receipt key only. */
export function extensionEnv(): Record<string, string> {
  const { kty, crv, x, y } = JSON.parse(receiptJwk()) as Record<string, string>;
  return {
    EXT_PLATFORM_ORIGIN: PLATFORM,
    EXT_RECEIPT_PUBLIC_JWK: JSON.stringify({ kty, crv, x, y }),
  };
}
