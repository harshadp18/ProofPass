import { secretHashHex, timingSafeEqualStr } from "@proofpass/core";
import { env } from "@/env";
import { ApiError, route } from "./http";

/** Housekeeping route: `GET` with the cron secret only (SPEC §7.3). */
export const cronRoute = (job: () => Promise<Record<string, number>>) =>
  route({ origin: "none" }, async ({ req }) => {
    const given =
      req.headers.get("authorization")?.replace(/^Bearer /, "") ?? req.headers.get("x-cron-secret");
    const [a, b] = await Promise.all([secretHashHex(given ?? ""), secretHashHex(env().CRON_SECRET)]);
    if (!given || !timingSafeEqualStr(a, b)) throw new ApiError("UNAUTHENTICATED");
    return Response.json(await job());
  });

export const methodNotAllowed = route({ origin: "none" }, async () => {
  throw new ApiError("METHOD_NOT_ALLOWED");
});
