import { CreateRequestBody } from "@proofpass/core/api/platform";
import { requireVerifierOrKey } from "@/server/api-keys";
import { readJson, route } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { createRequest } from "@/server/requests";

export const POST = route({ origin: "own-or-key" }, async ({ req }) => {
  const verifier = await requireVerifierOrKey(req);
  await rateLimit("create-request", verifier.id);
  const created = await createRequest(verifier, await readJson(req, CreateRequestBody));
  return Response.json(created, { status: 201 });
});
