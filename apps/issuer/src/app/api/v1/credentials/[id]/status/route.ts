import { Uuid } from "@proofpass/core";
import { CredentialStatusRequest } from "@proofpass/core/api/issuer";
import { requireAdmin } from "@/server/auth";
import { changeStatus } from "@/server/credentials";
import { ApiError, readJson, route } from "@/server/http";

export const POST = route<{ id: string }>({ origin: "own" }, async ({ req, params }) => {
  const admin = await requireAdmin(req);
  if (!Uuid.safeParse(params.id).success) throw new ApiError("NOT_FOUND");
  const body = await readJson(req, CredentialStatusRequest);
  return Response.json(await changeStatus(admin.id, params.id, body));
});
