import { clearSessionCookie, logout } from "@/server/auth";
import { noContent, route } from "@/server/http";

export const POST = route({ origin: "own" }, async ({ req }) => {
  await logout(req);
  return noContent({ "Set-Cookie": clearSessionCookie() });
});
