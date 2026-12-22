import { preflight, route } from "@/server/http";
import { readInbox } from "@/server/inbox";
import { assertNotBridge } from "@/server/kinds";
import { rateLimitIp } from "@/server/rate-limit";

export const GET = route({ origin: "wallet" }, async ({ req }) => {
  assertNotBridge();
  await rateLimitIp("inbox-get", req);
  return Response.json(await readInbox(req.headers.get("x-mailbox-secret")));
});
export const OPTIONS = preflight;
