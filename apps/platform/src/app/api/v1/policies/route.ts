import { requireVerifier } from "@/server/auth";
import { route } from "@/server/http";
import { listPolicies } from "@/server/policies";

export const GET = route({ origin: "own" }, async ({ req }) => {
  await requireVerifier(req, { active: true });
  return Response.json({ items: await listPolicies() });
});
