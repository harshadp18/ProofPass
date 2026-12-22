/**
 * Registers a demo issuer onchain and in the database (SPEC §9.20). Safe to repeat: nothing is
 * sent when the issuer is already registered. The issuer app must be running.
 *
 *   pnpm --filter @proofpass/platform register:issuer --origin <o> --name <n> --kind <k>
 */
import { parseArgs } from "node:util";
import { issuerIdHash, kidToBytes32 } from "@proofpass/core";
import { RegisterIssuerRequest } from "@proofpass/core/api/platform";
import { eq } from "drizzle-orm";
import deployments from "../../../packages/contracts/deployments.json";
import { closeDb, db } from "../src/db/client";
import { issuers } from "../src/db/schema";
import { env } from "../src/env";
import { registryReader } from "../src/server/chain";
import { previewIssuer, registerIssuer } from "../src/server/issuers";

async function main() {
  const { values } = parseArgs({
    options: {
      origin: { type: "string" },
      name: { type: "string" },
      kind: { type: "string" },
      controller: { type: "string", default: deployments.controller },
      /** Shows what would happen and sends nothing. */
      "dry-run": { type: "boolean", default: false },
    },
  });
  const preview = await previewIssuer(values.origin ?? "http://invalid");
  const input = RegisterIssuerRequest.parse({
    name: values.name,
    origin: values.origin,
    kind: values.kind,
    controllerAddress: values.controller,
    initialKid: preview.keys[0]!.kid,
  });
  const [row] = await db().select().from(issuers).where(eq(issuers.origin, input.origin));
  const id = issuerIdHash(input.origin);
  const onchain = await registryReader().getIssuer(id);
  const key = await registryReader().getKey(id, kidToBytes32(input.initialKid));
  console.log(`Chain ${env().chain.chainId}, registry ${env().chain.registryAddress}`);
  console.log(`Issuer ${input.origin} (${input.kind}), controller ${input.controllerAddress}`);
  console.log(`Key ${input.initialKid}: ${key.state} onchain; database row: ${row?.state ?? "none"}`);

  if (onchain.exists) {
    const same =
      onchain.metadataUri === preview.metadataUri &&
      onchain.active &&
      onchain.controller.toLowerCase() === input.controllerAddress.toLowerCase() &&
      key.state === "ACTIVE";
    if (!same) throw new Error("This origin is onchain with other values. Nothing was changed.");
    if (!row) {
      // The platform database was recreated: take over the registration that exists.
      await db()
        .insert(issuers)
        .values({ ...input, metadataUri: preview.metadataUri, issuerIdHash: id, state: "ACTIVE" });
      console.log("Already registered onchain; the database row was restored.");
    } else console.log("Already registered. Nothing was sent.");
    return;
  }
  if (row) throw new Error("There is a database row but no onchain issuer. Nothing was changed.");
  if (values["dry-run"]) {
    console.log("Dry run: one registerIssuer transaction would be sent.");
    return;
  }
  const { registerTx } = await registerIssuer(null, input);
  console.log(`Registered: https://sepolia.basescan.org/tx/${registerTx}`);
}

main()
  .catch((e: unknown) => {
    // No library message: an RPC error contains the provider URL.
    const known = e instanceof Error && ["Error", "ApiError", "ChainError"].includes(e.name);
    console.error(known ? (e as Error).message.split("\n")[0] : "Registration failed");
    process.exitCode = 1;
  })
  .finally(closeDb);
