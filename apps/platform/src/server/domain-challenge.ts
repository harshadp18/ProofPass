import type { DomainChallenge } from "@proofpass/core/api/platform";

/** DNS and HTTP challenge of a verifier domain (SPEC §8.2.4). */
export function domainChallenge(domain: string, token: string): DomainChallenge {
  const value = `proofpass-verify=${token}`;
  return {
    dnsName: `_proofpass-challenge.${domain}`,
    dnsValue: value,
    httpUrl: `https://${domain}/.well-known/proofpass-verification.txt`,
    httpBody: value,
  };
}
