import { MAX_VAULT_BODY_BYTES, VaultSignupRequest } from "@proofpass/core/api/vault";
import { limitSignup, signupVault, vaultRoute } from "@/server/holder-vaults";
import { readJson } from "@/server/http";

export const POST = vaultRoute(async ({ req }) => {
  await limitSignup(req);
  const setCookie = await signupVault(await readJson(req, VaultSignupRequest, MAX_VAULT_BODY_BYTES));
  return Response.json({ version: 1 }, { status: 201, headers: { "Set-Cookie": setCookie } });
});
