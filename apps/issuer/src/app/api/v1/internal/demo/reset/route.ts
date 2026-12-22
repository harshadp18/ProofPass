import { DemoResetRequest } from "@proofpass/core/api/issuer";
import { env } from "@/env";
import { requireAdmin } from "@/server/auth";
import { resetDemo } from "@/server/demo";
import { ApiError, noContent, readJson, route } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";

export const POST = route({ origin: "own" }, async ({ req }) => {
  if (!env().DEMO_MODE) throw new ApiError("NOT_FOUND");
  const admin = await requireAdmin(req);
  await readJson(req, DemoResetRequest);
  await rateLimit("demo-reset", admin.id);
  await resetDemo(admin.id);
  return noContent();
});
