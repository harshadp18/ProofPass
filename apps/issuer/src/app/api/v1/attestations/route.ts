import { AttestationsQuery } from "@proofpass/core/api/bridge";
import { listAttestations } from "@/server/attest";
import { requireAdmin } from "@/server/auth";
import { parseQuery, route } from "@/server/http";
import { assertBridge } from "@/server/kinds";

export const GET = route({ origin: "own" }, async ({ req, url }) => {
  assertBridge();
  await requireAdmin(req);
  return Response.json(await listAttestations(parseQuery(AttestationsQuery, url).cursor));
});
