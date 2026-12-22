import { Id22 } from "@proofpass/core";
import { requireVerifier } from "@/server/auth";
import { noContent, pathId, route } from "@/server/http";
import { cancelRequest } from "@/server/requests";

export const POST = route<{ id: string }>({ origin: "own" }, async ({ req, params }) => {
  const { verifier } = await requireVerifier(req, { active: true });
  await cancelRequest(verifier.id, pathId(Id22, params.id));
  return noContent();
});
