import { Id22 } from "@proofpass/core";
import { DeclineRequest } from "@proofpass/core/api/platform";
import { pathId, readJson, route } from "@/server/http";
import { rateLimitIp } from "@/server/rate-limit";
import { declineRequest } from "@/server/requests";

export const POST = route<{ id: string }>({ origin: "own" }, async ({ req, params }) => {
  await rateLimitIp("presentation", req);
  await readJson(req, DeclineRequest);
  return Response.json(await declineRequest(pathId(Id22, params.id)));
});
