import { VerifierSignupRequest } from "@proofpass/core/api/platform";
import { readJson, route } from "@/server/http";
import { signupVerifier } from "@/server/verifier-signup";

export const POST = route({ origin: "own" }, async ({ req }) => {
  const { setCookie, ...body } = await signupVerifier(req, await readJson(req, VerifierSignupRequest));
  return Response.json(body, { status: 201, headers: { "Set-Cookie": setCookie } });
});
