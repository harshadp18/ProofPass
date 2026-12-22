/**
 * Starts a local Hardhat node with the registry (chain 31337), and creates a throw-away database with both schemas, as `scripts/db-init.sql` and the migrations do.
 * It never touches the development databases.
 */
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { createPublicClient, createWalletClient, http, type Abi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { hardhatKey, SUPERUSER_URL, TEST_CHAIN_PORT, TEST_DB, TEST_REGISTRY, urlFor } from "./test-env";

const APPS = ["issuer", "platform"] as const;

export default async function setup() {
  const [stopChain] = await Promise.all([startChain(), createDatabase()]);
  return stopChain;
}

async function startChain(): Promise<() => void> {
  const contracts = resolve("../../packages/contracts");
  const url = `http://127.0.0.1:${TEST_CHAIN_PORT}`;
  const node = spawn(
    process.execPath,
    ["node_modules/hardhat/dist/src/cli.js", "node", "--port", String(TEST_CHAIN_PORT)],
    { cwd: contracts, stdio: "ignore" },
  );
  const stop = () => {
    if (node.exitCode !== null || node.pid === undefined) return;
    if (process.platform === "win32")
      execFileSync("taskkill", ["/PID", String(node.pid), "/T", "/F"], { stdio: "ignore" });
    else node.kill();
  };
  try {
    const client = createPublicClient({ chain: hardhat, transport: http(url) });
    for (let i = 0; ; i++) {
      if (node.exitCode !== null) throw new Error("The Hardhat node stopped (is the port in use?)");
      if (await client.getChainId().catch(() => null)) break;
      if (i > 120) throw new Error("The Hardhat node did not start");
      await new Promise((r) => setTimeout(r, 250));
    }
    const artifact = JSON.parse(
      readFileSync(
        resolve(contracts, "artifacts/contracts/IssuerRegistry.sol/IssuerRegistry.json"),
        "utf8",
      ),
    ) as { abi: Abi; bytecode: Hex };
    const account = privateKeyToAccount(hardhatKey(0));
    const wallet = createWalletClient({ account, chain: hardhat, transport: http(url) });
    const hash = await wallet.deployContract({ ...artifact, args: [86400, account.address] });
    const { contractAddress } = await client.waitForTransactionReceipt({ hash });
    if (contractAddress?.toLowerCase() !== TEST_REGISTRY.toLowerCase())
      throw new Error("unexpected registry address");
    return stop;
  } catch (e) {
    stop();
    throw e;
  }
}

export async function createDatabase(name = TEST_DB): Promise<void> {
  const root = postgres(SUPERUSER_URL, { max: 1, onnotice: () => {} });
  await root.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await root.unsafe(`CREATE DATABASE ${name}`);
  await root.unsafe(`GRANT CREATE ON DATABASE ${name} TO pp_migrator`);
  await root.end();

  const admin = postgres(SUPERUSER_URL.replace(/\/[^/]*$/, `/${name}`), {
    max: 1,
    onnotice: () => {},
  });
  await admin.unsafe("CREATE EXTENSION IF NOT EXISTS pgcrypto; REVOKE ALL ON SCHEMA public FROM PUBLIC;");
  for (const app of APPS) {
    await admin.unsafe(`
      CREATE SCHEMA ${app} AUTHORIZATION pp_migrator;
      GRANT USAGE ON SCHEMA ${app} TO pp_${app};
      ALTER DEFAULT PRIVILEGES FOR ROLE pp_migrator IN SCHEMA ${app}
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pp_${app};`);
  }
  await admin.end();

  const migrator = postgres(urlFor("pp_migrator", name), { max: 1, onnotice: () => {} });
  for (const app of APPS) {
    await migrate(drizzle(migrator), {
      migrationsFolder: resolve(`../${app}/src/db/migrations`),
      migrationsSchema: "drizzle",
      migrationsTable: `${app}_migrations`,
    });
  }
  await migrator.end();
}
