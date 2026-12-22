import { Id22 } from "@proofpass/core";
import { ApiError, route } from "./http";
import { assertNotBridge } from "./kinds";
import type { OfferAuth } from "./offers";
import { rateLimit, rateLimitIp, type RateLimitRoute } from "./rate-limit";

/** Wallet-facing offer route: CORS, rate limits, offer code or mailbox header (SPEC §8.1.4). */
export const offerRoute = (
  limit: RateLimitRoute,
  handler: (offerId: string, auth: OfferAuth, req: Request) => Promise<object>,
) =>
  route<{ offerId: string }>({ origin: "wallet" }, async ({ req, params }) => {
    assertNotBridge();
    await rateLimitIp(limit, req);
    if (!Id22.safeParse(params.offerId).success) throw new ApiError("NOT_FOUND");
    await rateLimit("offer-per-offer", params.offerId);
    const auth = {
      code: req.headers.get("x-offer-code"),
      mailbox: req.headers.get("x-mailbox-secret"),
    };
    return Response.json(await handler(params.offerId, auth, req));
  });
