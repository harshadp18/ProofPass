import { preflight } from "@/server/http";
import { previewOffer } from "@/server/offers";
import { offerRoute } from "@/server/wallet-route";

export const POST = offerRoute("offer-nonce", previewOffer);
export const OPTIONS = preflight;
