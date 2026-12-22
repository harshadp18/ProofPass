import { LoginRequest } from "@proofpass/core/api/platform";
import { login } from "@/server/auth";
import { noContent, readJson, route } from "@/server/http";

export const POST = route({ origin: "own" }, async ({ req }) =>
  noContent({ "Set-Cookie": await login(req, await readJson(req, LoginRequest)) }),
);
