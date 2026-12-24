import { OperatorSignupRequest } from "@proofpass/core/api/issuer";
import { signup } from "@/server/auth";
import { noContent, readJson, route } from "@/server/http";

export const POST = route({ origin: "own" }, async ({ req }) =>
  noContent({ "Set-Cookie": await signup(req, await readJson(req, OperatorSignupRequest)) }),
);
