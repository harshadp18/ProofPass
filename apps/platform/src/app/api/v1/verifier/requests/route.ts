import { CreateRequestBody } from "@proofpass/core/api/platform";
import { requireVerifier } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { createRequest } from "@/server/requests";

export const POST = route({ origin: "own" }, async ({ req }) => {
  const { verifier } = await requireVerifier(req, { active: true });
  await rateLimit("create-request", verifier.id);
  const created = await createRequest(verifier.id, await readJson(req, CreateRequestBody));
  return Response.json(created, { status: 201 });
});
