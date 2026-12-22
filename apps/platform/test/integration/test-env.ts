/** Test environment. Secrets are random for every run; the database roles use the local dev passwords. */
import { randomBytes } from "node:crypto";
import { mnemonicToAccount } from "viem/accounts";

const PORT = process.env.TEST_PG_PORT ?? "5433";
export const SUPERUSER_URL = `postgres://postgres:postgres@localhost:${PORT}/postgres`;
export const TEST_DB = "proofpass_test_platform";
export const urlFor = (role: string) => `postgres://${role}:${role}_dev@localhost:${PORT}/${TEST_DB}`;

const b64 = () => randomBytes(32).toString("base64");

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
  // Hardhat account 0, from its public test mnemonic.
  PLATFORM_ADMIN_PRIVATE_KEY: hardhatKey(0),
  CHAIN_CACHE_SECONDS: "0",
  STATUS_CACHE_SECONDS: "0",
  ALLOW_INSECURE_LOCALHOST: "true",
  STATUS_ANCHOR_REQUIRED: "false",
  CHAIN_ID: "31337",
  RPC_URL_PRIMARY: "http://127.0.0.1:8546",
  REGISTRY_ADDRESS: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
  TEST_ADMIN_PASSWORD: randomBytes(12).toString("hex"),
  TEST_VERIFIER_PASSWORD: randomBytes(12).toString("hex"),
});
