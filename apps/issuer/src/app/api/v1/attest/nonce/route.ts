import { AttestNonceRequest } from "@proofpass/core/api/bridge";
import { createAttestNonce } from "@/server/attest-nonce";
import { preflight, readJson, route } from "@/server/http";
import { assertBridge } from "@/server/kinds";
import { rateLimitIp } from "@/server/rate-limit";

export const POST = route({ origin: "wallet" }, async ({ req }) => {
  assertBridge();
  await rateLimitIp("attest-nonce", req);
  await readJson(req, AttestNonceRequest);
  return Response.json(createAttestNonce());
});
export const OPTIONS = preflight;
