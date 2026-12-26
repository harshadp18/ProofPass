import { MAX_VAULT_BODY_BYTES, VaultDeleteRequest, VaultPutRequest } from "@proofpass/core/api/vault";
import {
  clearVaultCookie,
  deleteVault,
  readVault,
  vaultRoute,
  withVaultSession,
  writeVault,
} from "@/server/holder-vaults";
import { noContent, readJson } from "@/server/http";

export const GET = vaultRoute(({ req }) => withVaultSession(req, (session) => readVault(req, session)));

// The session is checked before the large body is read.
export const PUT = vaultRoute(({ req }) =>
  withVaultSession(req, async ({ vaultId }) => {
    const body = await readJson(req, VaultPutRequest, MAX_VAULT_BODY_BYTES);
    return Response.json({ version: await writeVault(vaultId, body) });
  }),
);

export const DELETE = vaultRoute(async ({ req }) => {
  await deleteVault(req, (await readJson(req, VaultDeleteRequest)).authKey);
  return noContent({ "Set-Cookie": clearVaultCookie() });
});
