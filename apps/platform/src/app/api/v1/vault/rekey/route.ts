import { VaultRekeyRequest } from "@proofpass/core/api/vault";
import { rekeyVault, vaultRoute, withVaultSession } from "@/server/holder-vaults";
import { readJson } from "@/server/http";

export const POST = vaultRoute(({ req }) =>
  withVaultSession(req, async (session) => {
    const body = await readJson(req, VaultRekeyRequest);
    await rekeyVault(req, session, body);
    return Response.json({ keyEpoch: body.keyEpoch });
  }),
);
