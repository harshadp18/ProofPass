import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/env";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

// One pool per process, also across hot reloads in development.
const holder = globalThis as unknown as { __proofpassDb?: { db: Database; close(): Promise<void> } };

function connect() {
  const client = postgres(env().DATABASE_URL_PLATFORM, { max: 10, idle_timeout: 20, onnotice: () => {} });
  return { db: drizzle(client, { schema }), close: () => client.end({ timeout: 5 }) };
}

export const db = (): Database => (holder.__proofpassDb ??= connect()).db;

export async function closeDb(): Promise<void> {
  const current = holder.__proofpassDb;
  holder.__proofpassDb = undefined;
  await current?.close();
}
