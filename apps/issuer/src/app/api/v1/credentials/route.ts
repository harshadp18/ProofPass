import { CredentialsQuery } from "@proofpass/core/api/issuer";
import { requireAdmin } from "@/server/auth";
import { listCredentials } from "@/server/credentials";
import { parseQuery, route } from "@/server/http";

export const GET = route({ origin: "own" }, async ({ req, url }) => {
  await requireAdmin(req);
  return Response.json(await listCredentials(parseQuery(CredentialsQuery, url)));
});
