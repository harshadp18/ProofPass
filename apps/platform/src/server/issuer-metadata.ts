/** Issuer metadata (SPEC §5.8), fetched only for an origin that the caller has checked. */
import { isP256PublicJwk, publicJwkFrom, thumbprint, type JWK } from "@proofpass/core";
import { z } from "zod";
import { safeFetch } from "./safe-fetch";

const Metadata = z.object({
  issuer: z.string(),
  jwks: z.object({ keys: z.array(z.record(z.string(), z.unknown())).max(50) }),
});

export const metadataUriFor = (origin: string) => `${origin}/.well-known/jwt-vc-issuer`;

export class MetadataError extends Error {}

export interface IssuerMetadata {
  issuer: string;
  keys: Record<string, unknown>[];
}

/** Throws `SafeFetchError` when the host cannot be read, `MetadataError` when the answer is unusable. */
export async function fetchIssuerMetadata(origin: string, uri: string): Promise<IssuerMetadata> {
  const res = await safeFetch(uri, { allowedOrigin: origin, accept: "application/json" });
  if (res.status !== 200) throw new MetadataError("unexpected status");
  try {
    const { issuer, jwks } = Metadata.parse(JSON.parse(new TextDecoder().decode(res.body)));
    return { issuer, keys: jwks.keys };
  } catch {
    throw new MetadataError("not issuer metadata");
  }
}

/** A key counts only when it is a P-256 public key whose thumbprint equals its `kid`. */
export async function usableKey(key: Record<string, unknown>): Promise<{ kid: string; jwk: JWK } | null> {
  if (typeof key.kid !== "string" || !isP256PublicJwk(key)) return null;
  const jwk = publicJwkFrom(key);
  return (await thumbprint(jwk)) === key.kid ? { kid: key.kid, jwk } : null;
}
