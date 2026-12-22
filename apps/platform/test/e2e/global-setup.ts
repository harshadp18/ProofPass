/** Local chain, empty database, demo seed and the onchain registration of the College. */
import { execFileSync } from "node:child_process";
import { randomB64u43 } from "@proofpass/core";
import { privateKeyToAccount } from "viem/accounts";
import startChainAndDatabase from "../integration/global-setup";
import { hardhatKey } from "../integration/test-env";
import { ISSUER, issuerEnv, issuerPassword, platformEnv, verifierPassword } from "./env";

function run(cwd: string, env: Record<string, string>, script: string, ...args: string[]): void {
  execFileSync(process.execPath, ["--import", "tsx", script, ...args], {
    cwd,
    env: { ...process.env, ...env, NODE_ENV: "development" },
    stdio: ["ignore", "ignore", "inherit"],
  });
}

export default async function setup() {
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
        SEED_PARTNER_API_KEY: `pp_sk_${randomB64u43()}`,
      },
      "src/db/seed.ts",
    );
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
