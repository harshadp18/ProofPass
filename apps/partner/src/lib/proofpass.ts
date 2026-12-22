/**
 * Reference integration of ProofPass for a website with a server (SPEC §9.28): create a request, check
 * the browser that returns, fetch the result and verify its receipt. Server only.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { ReceiptJwksResponse } from "@proofpass/core/api/extension";
import { CreateRequestResponse, VerifierRequestResponse } from "@proofpass/core/api/platform";
import { verifyReceipt } from "@proofpass/core/receipt";
import type { z } from "zod";
import { env } from "@/env";

async function call<T extends z.ZodType>(path: string, schema: T, body?: object): Promise<z.output<T>> {
  const res = await fetch(`${env().PLATFORM_ORIGIN}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      authorization: `Bearer ${env().PARTNER_API_KEY}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body && JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`ProofPass answered ${res.status}`);
  return schema.parse(await res.json());
}

/** With a `returnUrl` the wallet comes back to it; keep `state` in an HttpOnly cookie until then. */
export async function createRequest(returnUrl?: string) {
  const state = randomBytes(32).toString("base64url");
  const request = await call("/api/v1/verifier/requests", CreateRequestResponse, {
    policyId: env().PARTNER_POLICY_ID,
    optionalClaims: [],
    ...(returnUrl ? { returnUrl, state } : {}),
  });
  return { ...request, state };
}

export function sameSecret(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Does this return belong to the browser that started the check? */
export const isOwnReturn = (cookie: string, query: URLSearchParams): boolean =>
  sameSecret(cookie, `${query.get("pp_request")}.${query.get("pp_state")}`);

/** The result as the platform signed it. `site` is this website's verified domain. */
export async function fetchResult(requestId: string, site: string) {
  const id = encodeURIComponent(requestId);
  const result = await call(`/api/v1/verifier/requests/${id}`, VerifierRequestResponse);
  if (!result.receipt)
    return { state: result.state, outcome: null, outcomeCode: null, ageOver18: null };
  const receipt = await verifyReceipt(result.receipt, {
    jwks: await call("/.well-known/proofpass-receipt-jwks.json", ReceiptJwksResponse),
    iss: env().PLATFORM_ORIGIN,
    aud: `https://${site}`,
    requestId,
    nonceHash: null,
    now: Math.floor(Date.now() / 1000),
  });
  const { ageOver18 } = receipt.disclosedClaims;
  return {
    state: result.state,
    outcome: receipt.outcome,
    outcomeCode: receipt.code,
    ageOver18: typeof ageOver18 === "boolean" ? ageOver18 : null,
  };
}
export type CheckResult = Awaited<ReturnType<typeof fetchResult>>;
