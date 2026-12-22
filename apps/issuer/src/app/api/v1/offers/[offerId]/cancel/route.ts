import { requireAdmin } from "@/server/auth";
import { noContent, route } from "@/server/http";
import { assertNotBridge } from "@/server/kinds";
import { cancelOffer } from "@/server/offers";

export const POST = route<{ offerId: string }>({ origin: "own" }, async ({ req, params }) => {
  assertNotBridge();
  const admin = await requireAdmin(req);
  await cancelOffer(admin.id, params.offerId);
  return noContent();
});
