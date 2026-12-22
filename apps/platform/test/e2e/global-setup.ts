/** Local chain, empty database, demo seed and the onchain registrations of the College and the bridge. */
import { execFileSync } from "node:child_process";
import postgres from "postgres";
import { privateKeyToAccount } from "viem/accounts";
import startChainAndDatabase, { createDatabase } from "../integration/global-setup";
import { hardhatKey, TEST_BRIDGE_DB, urlFor } from "../integration/test-env";
import {
  BRIDGE,
  bridgeEnv,
  extensionEnv,
  ISSUER,
  issuerEnv,
  issuerPassword,
  partnerKey,
  platformEnv,
  studentPassword,
  verifierPassword,
} from "./env";

function run(cwd: string, env: Record<string, string>, script: string, ...args: string[]): void {
  execFileSync(process.execPath, ["--import", "tsx", script, ...args], {
    cwd,
    env: { ...process.env, ...env, NODE_ENV: "development" },
    stdio: ["ignore", "ignore", "inherit"],
  });
}

/**
 * All tests come from one address and together pass the limits per minute, for example 10 proofs.
 * The limits themselves are tested in `test/integration`.
 */
function clearRateLimits(): () => Promise<void> {
  const tables = [
    [postgres(urlFor("pp_platform"), { max: 1 }), "platform"],
    [postgres(urlFor("pp_issuer"), { max: 1 }), "issuer"],
    [postgres(urlFor("pp_issuer", TEST_BRIDGE_DB), { max: 1 }), "issuer"],
  ] as const;
  const timer = setInterval(() => {
    for (const [sql, schema] of tables)
      sql`delete from ${sql(schema)}.rate_limits`.catch(() => undefined);
  }, 3_000);
  return async () => {
    clearInterval(timer);
    await Promise.all(tables.map(([sql]) => sql.end({ timeout: 2 })));
  };
}

export default async function setup() {
  run("../extension", extensionEnv(), "build.mjs", "dist-e2e");
  const stopChain = await startChainAndDatabase();
  try {
    await createDatabase(TEST_BRIDGE_DB);
    for (const env of [issuerEnv(), bridgeEnv()]) {
      run("../issuer", env, "scripts/generate-key.ts");
      const passwords = {
        SEED_ISSUER_ADMIN_PASSWORD: issuerPassword(),
        SEED_STUDENT_PASSWORD: studentPassword(),
      };
      run("../issuer", { ...env, ...passwords }, "src/db/seed.ts");
    }
    run(
      ".",
      {
        ...platformEnv(),
        SEED_PLATFORM_ADMIN_PASSWORD: verifierPassword(),
        SEED_VERIFIER_PASSWORD: verifierPassword(),
        SEED_PARTNER_API_KEY: partnerKey(),
        SEED_STUDENT_PASSWORD: studentPassword(),
      },
      "src/db/seed.ts",
    );
    // The first call compiles the route, which takes longer than the platform waits.
    await Promise.all([ISSUER, BRIDGE].map((o) => fetch(`${o}/.well-known/jwt-vc-issuer`)));
    for (const [origin, name, kind] of [
      [ISSUER, "Demo College of Engineering", "COLLEGE"],
      [BRIDGE, "ProofPass Document Bridge", "BRIDGE"],
    ] as const)
      run(
        ".",
        platformEnv(),
        "scripts/register-demo-issuer.ts",
        ...["--origin", origin, "--name", name, "--kind", kind],
        ...["--controller", privateKeyToAccount(hardhatKey(1)).address],
      );
  } catch (e) {
    stopChain();
    throw e;
  }
  const stopClearing = clearRateLimits();
  return async () => {
    await stopClearing();
    stopChain();
  };
}
