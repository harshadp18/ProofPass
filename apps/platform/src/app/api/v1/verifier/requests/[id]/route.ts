import { Id22 } from "@proofpass/core";
import { requireVerifier } from "@/server/auth";
import { pathId, route } from "@/server/http";
import { getVerifierRequest } from "@/server/requests";

export const GET = route<{ id: string }>({ origin: "own" }, async ({ req, params }) => {
  const { verifier } = await requireVerifier(req, { active: true });
  return Response.json(await getVerifierRequest(verifier.id, pathId(Id22, params.id)));
});
