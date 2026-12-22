import { ExtCreateRequest } from "@proofpass/core/api/extension";
import { createExtRequest } from "@/server/extension";
import { readJson, route } from "@/server/http";
import { rateLimit, rateLimitIp } from "@/server/rate-limit";

export const POST = route({ origin: "extension" }, async ({ req }) => {
  await rateLimit("ext-global", "all");
  await rateLimitIp("ext-create", req);
  const created = await createExtRequest(await readJson(req, ExtCreateRequest));
  return Response.json(created, { status: 201 });
});
