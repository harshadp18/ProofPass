import { Id22 } from "@proofpass/core";
import { PresentationRequest } from "@proofpass/core/api/platform";
import { z } from "zod";
import { pathId, readJson, route } from "@/server/http";
import { rateLimit, rateLimitIp } from "@/server/rate-limit";
import { verifyPresentation } from "@/server/verify-presentation";

// Length is step 1 of the verification (PRESENTATION_TOO_LARGE), not a malformed request.
const Body = PresentationRequest.extend({ presentation: z.string().min(1) });

export const POST = route<{ id: string }>({ origin: "own" }, async ({ req, params }) => {
  const id = pathId(Id22, params.id);
  await rateLimit("presentation-global", "all");
  await rateLimitIp("presentation", req);
  await rateLimit("presentation-per-request", id);
  const { presentation } = await readJson(req, Body);
  return Response.json(await verifyPresentation(id, presentation));
});
