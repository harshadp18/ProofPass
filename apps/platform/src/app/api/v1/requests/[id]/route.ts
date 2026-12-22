import { Id22 } from "@proofpass/core";
import { pathId, route } from "@/server/http";
import { rateLimitIp } from "@/server/rate-limit";
import { getWalletRequest } from "@/server/requests";

export const GET = route<{ id: string }>({ origin: "none" }, async ({ req, params }) => {
  await rateLimitIp("request-get", req);
  return Response.json(await getWalletRequest(pathId(Id22, params.id)));
});
