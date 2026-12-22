import { Uuid } from "@proofpass/core";
import { IssuerStateRequest } from "@proofpass/core/api/platform";
import { requirePlatformAdmin } from "@/server/auth";
import { pathId, readJson, route } from "@/server/http";
import { setIssuerState } from "@/server/issuers";

export const maxDuration = 90;

export const POST = route<{ id: string }>({ origin: "own" }, async ({ req, params }) => {
  const admin = await requirePlatformAdmin(req);
  const id = pathId(Uuid, params.id);
  const { active } = await readJson(req, IssuerStateRequest);
  return Response.json(await setIssuerState(admin.id, id, active));
});
