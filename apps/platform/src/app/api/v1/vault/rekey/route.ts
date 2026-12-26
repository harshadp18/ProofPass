import { VaultRekeyRequest } from "@proofpass/core/api/vault";
import { rekeyVault, vaultRoute } from "@/server/holder-vaults";
import { readJson } from "@/server/http";

export const POST = vaultRoute(async ({ req }) => {
  const body = await readJson(req, VaultRekeyRequest);
  await rekeyVault(req, body);
  return Response.json({ keyEpoch: body.keyEpoch });
});
