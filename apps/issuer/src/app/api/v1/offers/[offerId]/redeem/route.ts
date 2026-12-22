import { RedeemRequest } from "@proofpass/core/api/issuer";
import { preflight, readJson } from "@/server/http";
import { redeemOffer } from "@/server/offers";
import { offerRoute } from "@/server/wallet-route";

export const POST = offerRoute("offer-redeem", async (offerId, code, req) => {
  const { proof } = await readJson(req, RedeemRequest);
  return redeemOffer(offerId, code, proof);
});
export const OPTIONS = preflight;
