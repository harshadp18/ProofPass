import { AttestAadhaarRequest } from "@proofpass/core/api/bridge";
import { attestAadhaarQr } from "@/server/attest";
import { preflight, readJson, route } from "@/server/http";
import { assertBridge } from "@/server/kinds";
import { rateLimit, rateLimitIp } from "@/server/rate-limit";

/** A missing proof is a bad proof, not a malformed request (SPEC TI-26). */
const Body = AttestAadhaarRequest.extend({ proof: AttestAadhaarRequest.shape.proof.default("") });

export const POST = route({ origin: "wallet" }, async ({ req }) => {
  assertBridge();
  await rateLimitIp("attest-doc", req);
  await rateLimit("attest-global", "all");
  return Response.json(await attestAadhaarQr(await readJson(req, Body)));
});
export const OPTIONS = preflight;
