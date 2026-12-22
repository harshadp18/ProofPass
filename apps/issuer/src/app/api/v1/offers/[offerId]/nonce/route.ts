import { preflight } from "@/server/http";
import { createOfferNonce } from "@/server/offers";
import { offerRoute } from "@/server/wallet-route";

export const POST = offerRoute("offer-nonce", createOfferNonce);
export const OPTIONS = preflight;
