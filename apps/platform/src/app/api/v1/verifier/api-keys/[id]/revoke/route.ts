import { Uuid } from "@proofpass/core";
import { revokeApiKey } from "@/server/api-keys";
import { requireVerifier } from "@/server/auth";
import { noContent, pathId, route } from "@/server/http";

export const POST = route<{ id: string }>({ origin: "own" }, async ({ req, params }) => {
  const user = await requireVerifier(req, { active: false });
  await revokeApiKey(user, pathId(Uuid, params.id));
  return noContent();
});
