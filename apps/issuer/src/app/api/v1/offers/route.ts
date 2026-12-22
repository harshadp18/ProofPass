import { CreateOfferRequest } from "@proofpass/core/api/issuer";
import { requireAdmin } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { assertNotBridge } from "@/server/kinds";
import { createOffer } from "@/server/offers";

export const POST = route({ origin: "own" }, async ({ req }) => {
  assertNotBridge();
  const admin = await requireAdmin(req);
  const offer = await createOffer(admin.id, await readJson(req, CreateOfferRequest));
  return Response.json(offer, { status: 201 });
});
