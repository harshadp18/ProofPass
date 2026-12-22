import { AdminDemoResetRequest } from "@proofpass/core/api/platform";
import { env } from "@/env";
import { requirePlatformAdmin } from "@/server/auth";
import { resetDemo } from "@/server/demo";
import { ApiError, noContent, readJson, route } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";

export const POST = route({ origin: "own" }, async ({ req }) => {
  if (!env().DEMO_MODE) throw new ApiError("NOT_FOUND");
  const admin = await requirePlatformAdmin(req);
  await readJson(req, AdminDemoResetRequest);
  await rateLimit("demo-reset", admin.id);
  await resetDemo(admin.id);
  return noContent();
});
