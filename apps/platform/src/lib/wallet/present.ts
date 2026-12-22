/** Answering a verification request (SPEC §9.8 wallet-side check, §9.10). */
import { EXT_SITES, EXTENSION_VERIFIER_DOMAIN, policyHash } from "@proofpass/core";
import {
  DeclineResponse,
  PolicyJson,
  PresentationResponse,
  WalletRequestResponse,
} from "@proofpass/core/api/platform";
import { apiFetch } from "@/lib/api-client";
import { platformOrigin } from "./links";
import { resolveIssuer } from "./offers";
import type { ProofInput } from "./store";
import type { VaultCredential } from "./vault";

const requestUrl = (id: string) => `/api/v1/requests/${encodeURIComponent(id)}`;

export const fetchRequest = (id: string): Promise<WalletRequestResponse> =>
  apiFetch(requestUrl(id), { schema: WalletRequestResponse });

/** Does the request stay inside its published policy? If not, nothing may be shared. */
export async function followsPolicy(request: WalletRequestResponse): Promise<boolean> {
  const { id, version, policyHash: claimed } = request.policy;
  const policy = await apiFetch(`/api/v1/policies/${encodeURIComponent(id)}?version=${version}`, {
    schema: PolicyJson,
  });
  const inside = (part: readonly string[], whole: readonly string[]) =>
    part.every((c) => whole.includes(c));
  const asked = [...request.requiredClaims, ...request.optionalClaims];
  return (
    policy.id === id &&
    policy.version === version &&
    (await policyHash(policy)) === claimed &&
    policy.purpose === request.purpose &&
    inside(request.vcts, policy.vcts) &&
    inside(request.requiredClaims, policy.requiredClaims) &&
    inside(request.optionalClaims, policy.optionalClaims) &&
    !asked.some((c) => policy.forbiddenClaims.includes(c)) &&
    request.audience === `${platformOrigin()}/verifiers/${request.verifier.id}`
  );
}

/**
 * May this request be answered at all (§9.13)? A request of the extension must come from the
 * platform's own verifier and name a supported site; the domain is unique and cannot be registered.
 */
export function mayAnswer({ channel, siteOrigin, verifier }: WalletRequestResponse): boolean {
  if (verifier.state !== "ACTIVE") return false;
  return channel === "EXTENSION"
    ? verifier.domain === EXTENSION_VERIFIER_DOMAIN && EXT_SITES.some((s) => s.origin === siteOrigin)
    : verifier.domainVerified;
}

/** Credentials that can answer, newest first. */
export async function matchCredentials(
  credentials: VaultCredential[],
  request: WalletRequestResponse,
): Promise<VaultCredential[]> {
  const fitting = credentials.filter(
    (c) =>
      request.vcts.includes(c.vct) &&
      Date.parse(c.expiresAt) > Date.now() &&
      request.requiredClaims.every((name) => name in c.claims),
  );
  const origins = [...new Set(fitting.map((c) => c.iss))];
  const active = new Set(
    (await Promise.all(origins.map(resolveIssuer))).flatMap((issuer) => issuer?.origin ?? []),
  );
  return fitting
    .filter((c) => active.has(c.iss))
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}

export async function sendProof(
  request: WalletRequestResponse,
  disclose: string[],
  present: (proof: ProofInput) => Promise<string>,
): Promise<PresentationResponse> {
  const presentation = await present({ disclose, audience: request.audience, nonce: request.nonce });
  // The address is ours, never the one in the response.
  return apiFetch(`${requestUrl(request.requestId)}/presentation`, {
    method: "POST",
    body: { presentation },
    schema: PresentationResponse,
  });
}

export const declineRequest = (id: string): Promise<DeclineResponse> =>
  apiFetch(`${requestUrl(id)}/decline`, { method: "POST", body: {}, schema: DeclineResponse });
