import type { MeResponse } from "@proofpass/core/api/issuer";
import { requireAdmin } from "@/server/auth";
import { route } from "@/server/http";

export const GET = route({ origin: "own" }, async ({ req }) => {
  const { email } = await requireAdmin(req);
  return Response.json({ email } satisfies MeResponse);
});
