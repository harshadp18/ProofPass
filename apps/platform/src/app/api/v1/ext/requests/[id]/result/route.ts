import { Id22 } from "@proofpass/core";
import { ExtResultRequest } from "@proofpass/core/api/extension";
import { extResult } from "@/server/extension";
import { pathId, readJson, route } from "@/server/http";
import { rateLimitIp } from "@/server/rate-limit";

export const POST = route<{ id: string }>({ origin: "extension" }, async ({ req, params }) => {
  await rateLimitIp("ext-result", req);
  const { nonce } = await readJson(req, ExtResultRequest);
  return Response.json(await extResult(pathId(Id22, params.id), nonce));
});
