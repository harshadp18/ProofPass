import { Uuid } from "@proofpass/core";
import { requirePlatformAdmin } from "@/server/auth";
import { pathId, route } from "@/server/http";
import { suspendVerifier } from "@/server/verifiers";

export const POST = route<{ id: string }>({ origin: "own" }, async ({ req, params }) => {
  const admin = await requirePlatformAdmin(req);
  return Response.json(await suspendVerifier(admin.id, pathId(Uuid, params.id)));
});
