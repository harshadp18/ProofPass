import { Uuid } from "@proofpass/core";
import { requireAdmin } from "@/server/auth";
import { getCredential } from "@/server/credentials";
import { ApiError, route } from "@/server/http";

export const GET = route<{ id: string }>({ origin: "own" }, async ({ req, params }) => {
  await requireAdmin(req);
  if (!Uuid.safeParse(params.id).success) throw new ApiError("NOT_FOUND");
  return Response.json(await getCredential(params.id));
});
