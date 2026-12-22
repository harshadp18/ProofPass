import { route } from "@/server/http";
import { rateLimitIp } from "@/server/rate-limit";
import { readInbox } from "@/server/wallet-accounts";

export const GET = route({ origin: "none" }, async ({ req }) => {
  await rateLimitIp("wallet-inbox", req);
  return Response.json(await readInbox(req.headers.get("x-mailbox-secret")));
});
