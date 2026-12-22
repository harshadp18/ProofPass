import { Id22 } from "@proofpass/core";
import { requireVerifierOrKey } from "@/server/api-keys";
import { pathId, route } from "@/server/http";
import { getVerifierRequest } from "@/server/requests";

export const GET = route<{ id: string }>({ origin: "own-or-key" }, async ({ req, params }) => {
  const verifier = await requireVerifierOrKey(req);
  return Response.json(await getVerifierRequest(verifier, pathId(Id22, params.id)));
});
