/** Environment of the two E2E servers. The secrets are random and live only for one run. */
import { randomBytes } from "node:crypto";
import { hardhatKey, testEnv, urlFor } from "../integration/test-env";

export const PLATFORM = process.env.E2E_PLATFORM ?? "http://localhost:3100";
export const ISSUER = process.env.E2E_ISSUER ?? "http://localhost:3101";

/** Playwright loads this file in several processes; they inherit the first value. */
function shared(name: string, create: () => string): string {
  return (process.env[name] ??= create());
}
const hex = () => randomBytes(24).toString("hex");
const b64 = () => randomBytes(32).toString("base64");

export const issuerPassword = () => shared("E2E_ISSUER_PASSWORD", hex);
export const verifierPassword = () => shared("E2E_VERIFIER_PASSWORD", hex);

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
  ISSUER_ORIGINS: ISSUER,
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
  ISSUER_KEY_ENCRYPTION_KEY: shared("E2E_ISSUER_KEY", b64),
  ISSUER_CONTROLLER_PRIVATE_KEY: hardhatKey(1),
});
