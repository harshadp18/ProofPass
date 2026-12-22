import { Uuid } from "@proofpass/core";
import { AttestationStatusRequest } from "@proofpass/core/api/bridge";
import { changeAttestationStatus } from "@/server/attest";
import { requireAdmin } from "@/server/auth";
import { ApiError, readJson, route } from "@/server/http";
import { assertBridge } from "@/server/kinds";

export const POST = route<{ credentialId: string }>({ origin: "own" }, async ({ req, params }) => {
  assertBridge();
  const admin = await requireAdmin(req);
  if (!Uuid.safeParse(params.credentialId).success) throw new ApiError("NOT_FOUND");
  const body = await readJson(req, AttestationStatusRequest);
  return Response.json(await changeAttestationStatus(admin.id, params.credentialId, body));
});
