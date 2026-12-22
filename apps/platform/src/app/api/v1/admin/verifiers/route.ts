import { AdminVerifiersQuery } from "@proofpass/core/api/platform";
import { requirePlatformAdmin } from "@/server/auth";
import { parseQuery, route } from "@/server/http";
import { listVerifiers } from "@/server/verifiers";

export const GET = route({ origin: "own" }, async ({ req, url }) => {
  await requirePlatformAdmin(req);
  return Response.json(await listVerifiers(parseQuery(AdminVerifiersQuery, url).state));
});
