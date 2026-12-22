import { Id22 } from "@proofpass/core";
import { requireVerifierOrKey } from "@/server/api-keys";
import { noContent, pathId, route } from "@/server/http";
import { cancelRequest } from "@/server/requests";

export const POST = route<{ id: string }>({ origin: "own-or-key" }, async ({ req, params }) => {
  const verifier = await requireVerifierOrKey(req);
  await cancelRequest(verifier.id, pathId(Id22, params.id));
  return noContent();
});
