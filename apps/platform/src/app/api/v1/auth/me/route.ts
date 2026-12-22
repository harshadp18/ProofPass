import type { MeResponse } from "@proofpass/core/api/platform";
import { requireUser } from "@/server/auth";
import { domainChallenge } from "@/server/domain-challenge";
import { route } from "@/server/http";

export const GET = route({ origin: "own" }, async ({ req }) => {
  const { email, role, verifier } = await requireUser(req);
  const body: MeResponse = { email, role };
  if (verifier) {
    const { id, name, domain, state, domainToken } = verifier;
    body.verifier = { id, name, domain, state };
    if (state === "PENDING_DOMAIN") body.challenge = domainChallenge(domain, domainToken);
  }
  return Response.json(body);
});
