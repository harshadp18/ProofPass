import { MAX_VAULT_BODY_BYTES, VaultDeleteRequest, VaultPutRequest } from "@proofpass/core/api/vault";
import {
  clearVaultCookie,
  deleteVault,
  readVault,
  requireVaultSession,
  vaultRoute,
  writeVault,
} from "@/server/holder-vaults";
import { noContent, readJson } from "@/server/http";

export const GET = vaultRoute(({ req }) => readVault(req));

export const PUT = vaultRoute(async ({ req }) => {
  const vaultId = await requireVaultSession(req);
  const body = await readJson(req, VaultPutRequest, MAX_VAULT_BODY_BYTES);
  return Response.json({ version: await writeVault(vaultId, body) });
});

export const DELETE = vaultRoute(async ({ req }) => {
  await deleteVault(req, (await readJson(req, VaultDeleteRequest)).authKey);
  return noContent({ "Set-Cookie": clearVaultCookie() });
});
