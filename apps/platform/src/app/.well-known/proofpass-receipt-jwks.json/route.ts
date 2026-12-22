import { receiptJwks } from "@proofpass/core/receipt";
import { env } from "@/env";
import { route } from "@/server/http";

/** The one response of the platform that any origin may read: a public key (SPEC §8.2.7). */
export const GET = route({ origin: "none" }, async () =>
  Response.json(await receiptJwks(env().PLATFORM_RECEIPT_PRIVATE_JWK), {
    headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" },
  }),
);
