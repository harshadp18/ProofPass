import { PolicyValidateRequest } from "@proofpass/core/api/platform";
import { requireVerifier } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { validateRequested } from "@/server/policies";

export const POST = route({ origin: "own" }, async ({ req }) => {
  await requireVerifier(req, { active: false });
  const { policyId, requestedClaims } = await readJson(req, PolicyValidateRequest);
  return Response.json(await validateRequested(policyId, requestedClaims));
});
