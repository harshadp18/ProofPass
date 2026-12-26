import { VaultLoginRequest } from "@proofpass/core/api/vault";
import { loginVault, vaultRoute } from "@/server/holder-vaults";
import { readJson } from "@/server/http";

export const POST = vaultRoute(async ({ req }) => {
  const { setCookie, vault } = await loginVault(req, await readJson(req, VaultLoginRequest));
  return Response.json(vault, { headers: { "Set-Cookie": setCookie } });
});
