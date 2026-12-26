import { VaultParamsRequest } from "@proofpass/core/api/vault";
import { vaultParams, vaultRoute } from "@/server/holder-vaults";
import { readJson } from "@/server/http";

export const POST = vaultRoute(async ({ req }) =>
  Response.json(await vaultParams(req, (await readJson(req, VaultParamsRequest)).username)),
);
