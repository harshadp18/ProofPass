import { CreateApiKeyRequest } from "@proofpass/core/api/platform";
import { createApiKey, listApiKeys } from "@/server/api-keys";
import { requireVerifier } from "@/server/auth";
import { readJson, route } from "@/server/http";

export const GET = route({ origin: "own" }, async ({ req }) => {
  const { verifier } = await requireVerifier(req, { active: true });
  return Response.json(await listApiKeys(verifier.id));
});

export const POST = route({ origin: "own" }, async ({ req }) => {
  const user = await requireVerifier(req, { active: true });
  const { label } = await readJson(req, CreateApiKeyRequest);
  return Response.json(await createApiKey(user, label), { status: 201 });
});
