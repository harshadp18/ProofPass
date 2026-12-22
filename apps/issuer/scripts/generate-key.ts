/** Creates the first signing key (SPEC §9.2 step 1). Prints only public values. */
import { kidToBytes32 } from "@proofpass/core";
import { closeDb } from "../src/db/client";
import { createInitialKey } from "../src/server/keys";

async function main() {
  if (process.argv.includes("--force-new")) {
    throw new Error("Not supported here: a new key also needs an onchain change (key rotation, F-19).");
  }
  const key = await createInitialKey();
  if (!key) throw new Error("A current signing key already exists. Nothing was changed.");
  console.log(`kid:               ${key.kid}\nthumbprintBytes32: ${kidToBytes32(key.kid)}`);
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message.split("\n")[0] : "Key generation failed");
    process.exitCode = 1;
  })
  .finally(closeDb);
