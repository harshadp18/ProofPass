/** Test environment. Secrets are random for every run; the database roles use the local dev passwords. */
import { randomBytes } from "node:crypto";

const PORT = process.env.TEST_PG_PORT ?? "5433";
export const SUPERUSER_URL = `postgres://postgres:postgres@localhost:${PORT}/postgres`;
export const TEST_DB = "proofpass_test_issuer";
export const urlFor = (role: string) => `postgres://${role}:${role}_dev@localhost:${PORT}/${TEST_DB}`;

const b64 = () => randomBytes(32).toString("base64");

export const testEnv = (): Record<string, string> => ({
  NODE_ENV: "test",
  PLATFORM_ORIGIN: "http://localhost:3000",
  ISSUER_ORIGIN: "http://localhost:3001",
  ISSUER_KIND: "COLLEGE",
  ISSUER_DISPLAY_NAME: "Demo College of Engineering",
  DATABASE_URL_ISSUER: urlFor("pp_issuer"),
  SESSION_COOKIE_SECURE: "false",
  CRON_SECRET: randomBytes(24).toString("hex"),
  RATE_LIMIT_SECRET: b64(),
  DEMO_MODE: "true",
  ISSUER_KEY_ENCRYPTION_KEY: b64(),
  ISSUER_CONTROLLER_PRIVATE_KEY: `0x${randomBytes(32).toString("hex")}`,
  BRIDGE_NONCE_SECRET: b64(),
  ISSUER_SIGNUP_SECRET: randomBytes(24).toString("hex"),
  STATUS_ANCHOR_REQUIRED: "false",
  CHAIN_ID: "31337",
  RPC_URL_PRIMARY: "http://127.0.0.1:8545",
  REGISTRY_ADDRESS: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
  TEST_ADMIN_PASSWORD: randomBytes(12).toString("hex"),
});
