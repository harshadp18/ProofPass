/** Local chain, empty database, demo seed and the onchain registration of the College. */
import { execFileSync } from "node:child_process";
import { privateKeyToAccount } from "viem/accounts";
import startChainAndDatabase from "../integration/global-setup";
import { hardhatKey } from "../integration/test-env";
import {
  extensionEnv,
  ISSUER,
  issuerEnv,
  issuerPassword,
  partnerKey,
  platformEnv,
  verifierPassword,
} from "./env";

function run(cwd: string, env: Record<string, string>, script: string, ...args: string[]): void {
  execFileSync(process.execPath, ["--import", "tsx", script, ...args], {
    cwd,
    env: { ...process.env, ...env, NODE_ENV: "development" },
    stdio: ["ignore", "ignore", "inherit"],
  });
}

export default async function setup() {
  run("../extension", extensionEnv(), "build.mjs", "dist-e2e");
  const stopChain = await startChainAndDatabase();
  try {
    run("../issuer", issuerEnv(), "scripts/generate-key.ts");
    run("../issuer", { ...issuerEnv(), SEED_ISSUER_ADMIN_PASSWORD: issuerPassword() }, "src/db/seed.ts");
    run(
      ".",
      {
        ...platformEnv(),
        SEED_PLATFORM_ADMIN_PASSWORD: verifierPassword(),
        SEED_VERIFIER_PASSWORD: verifierPassword(),
        SEED_PARTNER_API_KEY: partnerKey(),
      },
      "src/db/seed.ts",
    );
    // The first call compiles the route, which takes longer than the platform waits.
    await fetch(`${ISSUER}/.well-known/jwt-vc-issuer`);
    run(
      ".",
      platformEnv(),
      "scripts/register-demo-issuer.ts",
      ...["--origin", ISSUER, "--name", "Demo College of Engineering", "--kind", "COLLEGE"],
      ...["--controller", privateKeyToAccount(hardhatKey(1)).address],
    );
  } catch (e) {
    stopChain();
    throw e;
  }
  return stopChain;
}
