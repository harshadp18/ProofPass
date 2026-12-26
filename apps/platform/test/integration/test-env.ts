/** Test environment. Secrets are random for every run; the database roles use the local dev passwords. */
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { mnemonicToAccount } from "viem/accounts";

const PORT = process.env.TEST_PG_PORT ?? "5433";
export const SUPERUSER_URL = `postgres://postgres:postgres@localhost:${PORT}/postgres`;
export const TEST_DB = "proofpass_test_platform";
/** Database of the bridge in the E2E tests. */
export const TEST_BRIDGE_DB = "proofpass_test_bridge";
export const urlFor = (role: string, database = TEST_DB) =>
  `postgres://${role}:${role}_dev@localhost:${PORT}/${database}`;

export const TEST_CHAIN_PORT = 8546;
/** First contract of Hardhat account 0. */
export const TEST_REGISTRY = "0x5FbDB2315678afecb367f032d93F642f64180aa3";

const b64 = () => randomBytes(32).toString("base64");

/** A new receipt key as one-line JSON (§5.15). */
export const receiptKey = (): string =>
  JSON.stringify(
    generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" }),
  );
/** Any well-formed id: the tests set the `Origin` header themselves. */
export const TEST_EXTENSION_ID = "abcdefghijklmnopabcdefghijklmnop";

export const hardhatKey = (addressIndex: number) => {
  const account = mnemonicToAccount(`${"test ".repeat(11)}junk`, { addressIndex });
  return `0x${Buffer.from(account.getHdKey().privateKey!).toString("hex")}` as const;
};

export const testEnv = (): Record<string, string> => ({
  NODE_ENV: "test",
  PLATFORM_ORIGIN: "http://localhost:3000",
  NEXT_PUBLIC_PLATFORM_ORIGIN: "http://localhost:3000",
  ISSUER_ORIGINS: "http://localhost:3901",
  DATABASE_URL_PLATFORM: urlFor("pp_platform"),
  SESSION_COOKIE_SECURE: "false",
  CRON_SECRET: randomBytes(24).toString("hex"),
  RATE_LIMIT_SECRET: b64(),
  DEMO_MODE: "true",
  PLATFORM_RECEIPT_PRIVATE_JWK: receiptKey(),
  EXTENSION_ID: TEST_EXTENSION_ID,
  NEXT_PUBLIC_WALLET_SYNC_ENABLED: "true",
  VAULT_INDEX_SECRET: b64(),
  ADMIN_SIGNUP_SECRET: randomBytes(24).toString("hex"),
  // Hardhat account 0, from its public test mnemonic.
  PLATFORM_ADMIN_PRIVATE_KEY: hardhatKey(0),
  CHAIN_CACHE_SECONDS: "0",
  STATUS_CACHE_SECONDS: "0",
  ALLOW_INSECURE_LOCALHOST: "true",
  STATUS_ANCHOR_REQUIRED: "false",
  CHAIN_ID: "31337",
  RPC_URL_PRIMARY: `http://127.0.0.1:${TEST_CHAIN_PORT}`,
  REGISTRY_ADDRESS: TEST_REGISTRY,
  TEST_ADMIN_PASSWORD: randomBytes(12).toString("hex"),
  TEST_VERIFIER_PASSWORD: randomBytes(12).toString("hex"),
});
