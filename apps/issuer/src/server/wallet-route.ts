import { Id22 } from "@proofpass/core";
import { ApiError, route } from "./http";
import { assertNotBridge } from "./kinds";
import { rateLimit, rateLimitIp, type RateLimitRoute } from "./rate-limit";

/** Wallet-facing offer route: CORS, rate limits, offer code header (SPEC §8.1.4). */
export const offerRoute = (
  limit: RateLimitRoute,
  handler: (offerId: string, code: string | null, req: Request) => Promise<object>,
) =>
  route<{ offerId: string }>({ origin: "wallet" }, async ({ req, params }) => {
    assertNotBridge();
    await rateLimitIp(limit, req);
    if (!Id22.safeParse(params.offerId).success) throw new ApiError("NOT_FOUND");
    await rateLimit("offer-per-offer", params.offerId);
    return Response.json(await handler(params.offerId, req.headers.get("x-offer-code"), req));
  });
