import { VerifyDomainRequest } from "@proofpass/core/api/platform";
import { requireVerifier } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { verifyDomain } from "@/server/verifier-signup";

export const POST = route({ origin: "own" }, async ({ req }) => {
  const user = await requireVerifier(req, { active: false });
  await rateLimit("verify-domain", user.verifier.id);
  const { method } = await readJson(req, VerifyDomainRequest);
  return Response.json(await verifyDomain(user, method));
});
