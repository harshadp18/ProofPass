import { OperatorSignupRequest } from "@proofpass/core/api/platform";
import { signupAdmin } from "@/server/auth";
import { noContent, readJson, route } from "@/server/http";

/** Platform admins. An organisation signs up at `/api/v1/verifiers/signup`. */
export const POST = route({ origin: "own" }, async ({ req }) =>
  noContent({ "Set-Cookie": await signupAdmin(req, await readJson(req, OperatorSignupRequest)) }),
);
