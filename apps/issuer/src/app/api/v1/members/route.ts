import { MembersQuery } from "@proofpass/core/api/issuer";
import { requireAdmin } from "@/server/auth";
import { parseQuery, route } from "@/server/http";
import { assertNotBridge } from "@/server/kinds";
import { searchMembers } from "@/server/members";

export const GET = route({ origin: "own" }, async ({ req, url }) => {
  assertNotBridge();
  await requireAdmin(req);
  return Response.json(await searchMembers(parseQuery(MembersQuery, url).q));
});
